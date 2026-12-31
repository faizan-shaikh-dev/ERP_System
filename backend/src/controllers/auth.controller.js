import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { db, withTransaction } from '../db.js';
import { recordAuditEvent } from '../lib/audit.js';
import { AppError, serializeErrorForLog } from '../lib/errors.js';
import { LoginThrottle } from '../lib/login-throttle.js';
import { isEmailOtpConfigured, sendPasswordResetOtpEmail } from '../lib/mailer.js';
import {
  generateNumericOtp,
  generateRecoveryCodes,
  hashSecretCode,
  normalizeRecoveryCode,
  safeHexEqual,
} from '../lib/recovery.js';
import { normalizeOptionalText, normalizeRequiredText } from '../lib/validation.js';
import { CSRF_COOKIE, SESSION_COOKIE } from '../middlewares/auth.middleware.js';
import { userModel } from '../models/user.model.js';

const dummyPasswordHash = await argon2.hash(randomBytes(32).toString('hex'), { type: argon2.argon2id });
const OTP_EXPIRY_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatUserProfile(row) {
  return {
    id: String(row.id),
    username: row.username,
    displayName: row.display_name,
    email: row.email ?? null,
    phone: row.phone ?? null,
    role: row.role,
  };
}

export function createAuthController(app, { loginThrottle = new LoginThrottle() } = {}) {
  return {
    async login(request, reply) {
      const username = request.body.username.trim();
      const password = request.body.password;
      if (!username) {
        return reply.code(400).send({ error: 'Username or password is invalid', code: 'VALIDATION_ERROR' });
      }

      if (loginThrottle.isLocked(username)) {
        return reply.code(429).send({ error: 'Too many login attempts. Try again later.', code: 'RATE_LIMITED' });
      }

      const user = await userModel.findByUsername(username);
      const passwordMatches = await argon2
        .verify(user?.password_hash ?? dummyPasswordHash, password)
        .catch(() => false);

      if (!user || !user.is_active || !passwordMatches) {
        loginThrottle.recordFailure(username);
        await recordAuditEvent(db, {
          actorUserId: user?.id ?? null,
          action: 'auth.login.failed',
          entityType: 'app_user',
          entityId: user?.id ?? null,
          requestId: request.id,
          afterData: { username },
        }).catch((err) => {
          const safeErr = serializeErrorForLog(err);
          request.log.error({ error: safeErr }, `Failed to write login failure audit event [${safeErr.code ?? safeErr.name}]: ${safeErr.sqlMessage ?? safeErr.message}`);
        });
        return reply.code(401).send({ error: 'Username or password is incorrect', code: 'INVALID_CREDENTIALS' });
      }

      loginThrottle.reset(username);
      await withTransaction(async (conn) => {
        await userModel.updateLastLogin(user.id, conn);
        await recordAuditEvent(conn, {
          actorUserId: user.id,
          action: 'auth.login.success',
          entityType: 'app_user',
          entityId: user.id,
          requestId: request.id,
          afterData: { username: user.username },
        });
      });

      const userProfile = formatUserProfile(user);
      const csrfToken = app.issueSessionCookies(reply, {
        ...userProfile,
        tokenVersion: Number(user.token_version),
      });
      return { user: userProfile, csrfToken };
    },

    async me(request) {
      const { id, username, displayName, email, phone, role } = request.currentUser;
      const unusedRecoveryCodes = await userModel.countUnusedRecoveryCodes(id);
      return {
        user: { id, username, displayName, email, phone, role },
        csrfToken: request.cookies?.[CSRF_COOKIE] ?? null,
        recovery: {
          unusedRecoveryCodes,
          emailOtpConfigured: isEmailOtpConfigured(),
        },
      };
    },

    async updateProfile(request) {
      const displayName = normalizeRequiredText(request.body.displayName);
      if (!displayName) {
        throw new AppError(400, 'Display name is required', 'VALIDATION_ERROR');
      }

      const emailRaw = normalizeOptionalText(request.body.email);
      const email = emailRaw ? emailRaw.toLowerCase() : null;
      if (email !== null && !EMAIL_REGEX.test(email)) {
        throw new AppError(400, 'Enter a valid email address', 'VALIDATION_ERROR');
      }

      const phone = normalizeOptionalText(request.body.phone) ?? null;
      if (phone !== null && !/^[0-9+\-\s()]{7,20}$/.test(phone)) {
        throw new AppError(400, 'Enter a valid mobile number', 'VALIDATION_ERROR');
      }

      const userId = request.currentUser.id;
      const updatedUser = await withTransaction(async (conn) => {
        const before = await userModel.findActiveById(userId, conn);
        if (!before) {
          throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
        }
        const after = await userModel.updateProfile(userId, { displayName, email, phone }, conn);
        await recordAuditEvent(conn, {
          actorUserId: userId,
          action: 'auth.profile_updated',
          entityType: 'app_user',
          entityId: userId,
          requestId: request.id,
          beforeData: formatUserProfile(before),
          afterData: formatUserProfile(after),
        });
        return formatUserProfile(after);
      });

      return { user: updatedUser };
    },

    async logout(request, reply) {
      const hasSessionCookie = Boolean(request.cookies?.[SESSION_COOKIE]);
      if (hasSessionCookie) {
        await app.verifyCsrf(request, reply);
        if (reply.sent) return;

        try {
          await request.jwtVerify({ onlyCookie: true });
          const userId = request.user?.sub;
          const tokenVersion = Number(request.user?.tv);
          if (userId && Number.isInteger(tokenVersion) && tokenVersion >= 1) {
            await withTransaction(async (conn) => {
              const affected = await userModel.incrementTokenVersionIfMatches(userId, tokenVersion, conn);
              if (affected > 0) {
                await recordAuditEvent(conn, {
                  actorUserId: userId,
                  action: 'auth.logout',
                  entityType: 'app_user',
                  entityId: userId,
                  requestId: request.id,
                });
              }
            });
          }
        } catch {
          // Invalid or expired session cookie still gets cleared below.
        }
      }

      app.clearSessionCookies(reply);
      return { status: 'logged_out' };
    },

    async changePassword(request, reply) {
      const { currentPassword, newPassword } = request.body;
      if (currentPassword === newPassword) {
        throw new AppError(400, 'New password must be different from the current password', 'PASSWORD_UNCHANGED');
      }

      const user = await userModel.findActiveWithPasswordById(request.currentUser.id);
      if (!user) {
        app.clearSessionCookies(reply);
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const matches = await argon2.verify(user.password_hash, currentPassword).catch(() => false);
      if (!matches) {
        await recordAuditEvent(db, {
          actorUserId: user.id,
          action: 'auth.password_change.failed',
          entityType: 'app_user',
          entityId: user.id,
          requestId: request.id,
        }).catch((err) => {
          const safeErr = serializeErrorForLog(err);
          request.log.error({ error: safeErr }, `Failed to write password change failure audit event [${safeErr.code ?? safeErr.name}]: ${safeErr.sqlMessage ?? safeErr.message}`);
        });
        throw new AppError(401, 'Current password is incorrect', 'INVALID_CREDENTIALS');
      }

      const newPasswordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
      const nextTokenVersion = await withTransaction(async (conn) => {
        const version = await userModel.updatePasswordAndRevokeSessions(user.id, newPasswordHash, conn);
        await recordAuditEvent(conn, {
          actorUserId: user.id,
          action: 'auth.password_changed',
          entityType: 'app_user',
          entityId: user.id,
          requestId: request.id,
          afterData: { tokenVersion: version },
        });
        return version;
      });

      const csrfToken = app.issueSessionCookies(reply, {
        ...formatUserProfile(user),
        tokenVersion: nextTokenVersion,
      });
      return { status: 'password_changed', csrfToken };
    },

    async regenerateRecoveryCodes(request) {
      const user = await userModel.findActiveWithPasswordById(request.currentUser.id);
      if (!user) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const matches = await argon2.verify(user.password_hash, request.body.currentPassword).catch(() => false);
      if (!matches) {
        throw new AppError(401, 'Current password is incorrect', 'INVALID_CREDENTIALS');
      }

      const generated = generateRecoveryCodes(8);
      await withTransaction(async (conn) => {
        await userModel.replaceRecoveryCodes(user.id, generated.map((c) => c.hash), conn);
        await recordAuditEvent(conn, {
          actorUserId: user.id,
          action: 'auth.recovery_codes_regenerated',
          entityType: 'app_user',
          entityId: user.id,
          requestId: request.id,
          afterData: { count: generated.length },
        });
      });

      // Plaintext recovery codes are returned ONCE and never stored or logged.
      return {
        recoveryCodes: generated.map((c) => c.formatted),
        unusedRecoveryCodes: generated.length,
      };
    },

    async requestPasswordResetOtp(request, reply) {
      if (!isEmailOtpConfigured()) {
        throw new AppError(
          503,
          'Email OTP is not configured on this server yet. Use a backup Recovery Code or run `npm run admin:reset-password` locally.',
          'SMTP_NOT_CONFIGURED',
        );
      }

      const identifier = request.body.identifier.trim().toLowerCase();
      const genericResponse = {
        status: 'ok',
        message: 'If an active account with a saved email matches, a 6-digit OTP has been sent.',
      };

      const user = await userModel.findByIdentifier(identifier);
      if (!user || !user.is_active || !user.email) {
        return reply.code(200).send(genericResponse);
      }

      const otp = generateNumericOtp(6);
      const otpHash = hashSecretCode(`otp:${user.id}:${otp}`);

      await withTransaction(async (conn) => {
        await userModel.invalidateActiveOtps(user.id, conn);
        await userModel.createPasswordResetOtp(user.id, otpHash, OTP_EXPIRY_MINUTES, conn);
        await recordAuditEvent(conn, {
          actorUserId: user.id,
          action: 'auth.password_reset_otp.requested',
          entityType: 'app_user',
          entityId: user.id,
          requestId: request.id,
        });
      });

      try {
        await sendPasswordResetOtpEmail({
          to: user.email,
          username: user.username,
          otp,
          expiresMinutes: OTP_EXPIRY_MINUTES,
        });
      } catch (err) {
        request.log.error({ err }, 'Failed to send password reset OTP email');
        throw new AppError(502, 'Could not send OTP email. Please try again or use a Recovery Code.', 'EMAIL_SEND_FAILED');
      }

      return genericResponse;
    },

    async resetPasswordWithOtp(request) {
      const identifier = request.body.identifier.trim().toLowerCase();
      const { otp, newPassword } = request.body;

      const user = await userModel.findByIdentifier(identifier);
      if (!user || !user.is_active) {
        throw new AppError(401, 'Invalid or expired OTP', 'INVALID_OTP');
      }

      const candidateHash = hashSecretCode(`otp:${user.id}:${otp}`);
      const newPasswordHash = await argon2.hash(newPassword, { type: argon2.argon2id });

      await withTransaction(async (conn) => {
        const otpRow = await userModel.findLatestActiveOtpForUpdate(user.id, conn);
        if (!otpRow || Boolean(otpRow.is_expired) || Number(otpRow.attempts) >= MAX_OTP_ATTEMPTS) {
          throw new AppError(401, 'Invalid or expired OTP', 'INVALID_OTP');
        }

        if (!safeHexEqual(otpRow.otp_hash, candidateHash)) {
          await userModel.incrementOtpAttempts(otpRow.id, conn);
          throw new AppError(401, 'Invalid or expired OTP', 'INVALID_OTP');
        }

        await userModel.markOtpUsed(otpRow.id, conn);
        await userModel.invalidateActiveOtps(user.id, conn);
        const version = await userModel.updatePasswordAndRevokeSessions(user.id, newPasswordHash, conn);
        loginThrottle.reset(user.username);
        await recordAuditEvent(conn, {
          actorUserId: user.id,
          action: 'auth.password_reset_via_otp',
          entityType: 'app_user',
          entityId: user.id,
          requestId: request.id,
          afterData: { tokenVersion: version },
        });
      });

      return { status: 'password_reset' };
    },

    async resetPasswordWithRecoveryCode(request) {
      const username = request.body.username.trim();
      const normalizedCode = normalizeRecoveryCode(request.body.recoveryCode);
      const { newPassword } = request.body;

      if (normalizedCode.length !== 16) {
        throw new AppError(401, 'Username or recovery code is invalid', 'INVALID_RECOVERY_CODE');
      }

      const user = await userModel.findByUsername(username);
      if (!user || !user.is_active) {
        throw new AppError(401, 'Username or recovery code is invalid', 'INVALID_RECOVERY_CODE');
      }

      const candidateHash = hashSecretCode(normalizedCode);
      const newPasswordHash = await argon2.hash(newPassword, { type: argon2.argon2id });

      await withTransaction(async (conn) => {
        const unusedRows = await userModel.findUnusedRecoveryCodesForUpdate(user.id, conn);
        const matched = unusedRows.find((row) => safeHexEqual(row.code_hash, candidateHash));
        if (!matched) {
          await recordAuditEvent(conn, {
            actorUserId: user.id,
            action: 'auth.recovery_code.failed',
            entityType: 'app_user',
            entityId: user.id,
            requestId: request.id,
          });
          throw new AppError(401, 'Username or recovery code is invalid', 'INVALID_RECOVERY_CODE');
        }

        await userModel.markRecoveryCodeUsed(matched.id, conn);
        await userModel.invalidateActiveOtps(user.id, conn);
        const version = await userModel.updatePasswordAndRevokeSessions(user.id, newPasswordHash, conn);
        loginThrottle.reset(user.username);
        await recordAuditEvent(conn, {
          actorUserId: user.id,
          action: 'auth.password_reset_via_recovery_code',
          entityType: 'app_user',
          entityId: user.id,
          requestId: request.id,
          afterData: { tokenVersion: version },
        });
      });

      const remaining = await userModel.countUnusedRecoveryCodes(user.id);
      return { status: 'password_reset', unusedRecoveryCodes: remaining };
    },
  };
}
