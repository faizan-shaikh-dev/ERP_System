import { db } from '../db.js';

export const userModel = {
  async findByUsername(username, executor = db) {
    const [rows] = await executor.execute(
      `SELECT id, username, display_name, email, phone, password_hash, role, is_active, token_version
       FROM app_users
       WHERE username = ?
       LIMIT 1`,
      [username],
    );
    return rows[0] ?? null;
  },

  async findByIdentifier(identifier, executor = db) {
    const [rows] = await executor.execute(
      `SELECT id, username, display_name, email, phone, role, is_active, token_version
       FROM app_users
       WHERE (username = ? OR email = ?)
       LIMIT 1`,
      [identifier, identifier],
    );
    return rows[0] ?? null;
  },

  async findActiveById(id, executor = db) {
    const [rows] = await executor.execute(
      `SELECT id, username, display_name, email, phone, role, token_version
       FROM app_users
       WHERE id = ? AND is_active = TRUE
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findActiveWithPasswordById(id, executor = db) {
    const [rows] = await executor.execute(
      `SELECT id, username, display_name, email, phone, role, password_hash, token_version
       FROM app_users
       WHERE id = ? AND is_active = TRUE
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async updateProfile(id, { displayName, email, phone }, executor) {
    await executor.execute(
      'UPDATE app_users SET display_name = ?, email = ?, phone = ? WHERE id = ?',
      [displayName, email, phone, id],
    );
    return this.findActiveById(id, executor);
  },

  async updateLastLogin(id, executor = db) {
    await executor.execute(
      'UPDATE app_users SET last_login_at = CURRENT_TIMESTAMP(6) WHERE id = ?',
      [id],
    );
  },

  async incrementTokenVersionIfMatches(id, expectedTokenVersion, executor = db) {
    const [result] = await executor.execute(
      'UPDATE app_users SET token_version = token_version + 1 WHERE id = ? AND token_version = ?',
      [id, expectedTokenVersion],
    );
    return result.affectedRows;
  },

  async updatePasswordAndRevokeSessions(id, passwordHash, executor = db) {
    await executor.execute(
      'UPDATE app_users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?',
      [passwordHash, id],
    );
    const [[row]] = await executor.execute(
      'SELECT token_version FROM app_users WHERE id = ? LIMIT 1',
      [id],
    );
    return Number(row.token_version);
  },

  // Free offline/online Backup Recovery Codes
  async countUnusedRecoveryCodes(userId, executor = db) {
    const [[row]] = await executor.execute(
      'SELECT COUNT(*) AS cnt FROM account_recovery_codes WHERE user_id = ? AND used_at IS NULL',
      [userId],
    );
    return Number(row.cnt);
  },

  async replaceRecoveryCodes(userId, codeHashes, executor) {
    await executor.execute('DELETE FROM account_recovery_codes WHERE user_id = ?', [userId]);
    for (const hash of codeHashes) {
      await executor.execute(
        'INSERT INTO account_recovery_codes (user_id, code_hash) VALUES (?, ?)',
        [userId, hash],
      );
    }
  },

  async findUnusedRecoveryCodesForUpdate(userId, executor) {
    const [rows] = await executor.execute(
      'SELECT id, code_hash FROM account_recovery_codes WHERE user_id = ? AND used_at IS NULL FOR UPDATE',
      [userId],
    );
    return rows;
  },

  async markRecoveryCodeUsed(codeId, executor) {
    await executor.execute(
      'UPDATE account_recovery_codes SET used_at = CURRENT_TIMESTAMP(6) WHERE id = ?',
      [codeId],
    );
  },

  // Free Email OTP reset tracking
  async invalidateActiveOtps(userId, executor) {
    await executor.execute(
      'UPDATE password_reset_otps SET used_at = CURRENT_TIMESTAMP(6) WHERE user_id = ? AND used_at IS NULL',
      [userId],
    );
  },

  async createPasswordResetOtp(userId, otpHash, expiresMinutes, executor) {
    await executor.execute(
      `INSERT INTO password_reset_otps (user_id, otp_hash, attempts, expires_at)
       VALUES (?, ?, 0, DATE_ADD(CURRENT_TIMESTAMP(6), INTERVAL ? MINUTE))`,
      [userId, otpHash, expiresMinutes],
    );
  },

  async findLatestActiveOtpForUpdate(userId, executor) {
    const [rows] = await executor.execute(
      `SELECT id, otp_hash, attempts, expires_at,
              (expires_at <= CURRENT_TIMESTAMP(6)) AS is_expired
       FROM password_reset_otps
       WHERE user_id = ? AND used_at IS NULL
       ORDER BY id DESC
       LIMIT 1
       FOR UPDATE`,
      [userId],
    );
    return rows[0] ?? null;
  },

  async incrementOtpAttempts(otpId, executor) {
    await executor.execute(
      'UPDATE password_reset_otps SET attempts = attempts + 1 WHERE id = ?',
      [otpId],
    );
  },

  async markOtpUsed(otpId, executor) {
    await executor.execute(
      'UPDATE password_reset_otps SET used_at = CURRENT_TIMESTAMP(6) WHERE id = ?',
      [otpId],
    );
  },
};
