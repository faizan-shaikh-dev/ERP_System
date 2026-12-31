import { randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { userModel } from '../models/user.model.js';

export const SESSION_COOKIE = 'erp_session';
export const CSRF_COOKIE = 'erp_csrf';
export const CSRF_HEADER = 'x-csrf-token';
export const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
export const JWT_ISSUER = 'madhukar-aqua-erp';
export const JWT_AUDIENCE = 'madhukar-aqua-erp-web';

export function createCsrfToken() {
  return randomBytes(32).toString('base64url');
}

export function tokensEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function issueSessionCookies(app, reply, user) {
  const token = app.jwt.sign(
    {
      sub: String(user.id),
      username: user.username,
      role: user.role,
      tv: Number(user.tokenVersion),
    },
    {
      algorithm: 'HS256',
      iss: JWT_ISSUER,
      aud: JWT_AUDIENCE,
      expiresIn: '8h',
    },
  );
  const csrfToken = createCsrfToken();
  const secure = config.nodeEnv === 'production';
  const domainOption = config.cookieDomain ? { domain: config.cookieDomain } : {};

  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
    ...domainOption,
  });
  reply.setCookie(CSRF_COOKIE, csrfToken, {
    httpOnly: false,
    secure,
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
    ...domainOption,
  });
  return csrfToken;
}

export function clearSessionCookies(reply) {
  const secure = config.nodeEnv === 'production';
  const domainOption = config.cookieDomain ? { domain: config.cookieDomain } : {};
  reply.clearCookie(SESSION_COOKIE, { httpOnly: true, secure, sameSite: 'strict', path: '/', ...domainOption });
  reply.clearCookie(CSRF_COOKIE, { httpOnly: false, secure, sameSite: 'strict', path: '/', ...domainOption });
}

export async function authenticateMiddleware(request, reply) {
  try {
    await request.jwtVerify({ onlyCookie: true });
  } catch {
    return reply.code(401).send({ error: 'Authentication required', code: 'UNAUTHORIZED' });
  }

  const tokenVersion = Number(request.user?.tv);
  if (!request.user?.sub || !Number.isInteger(tokenVersion) || tokenVersion < 1) {
    clearSessionCookies(reply);
    return reply.code(401).send({ error: 'Authentication required', code: 'UNAUTHORIZED' });
  }

  const user = await userModel.findActiveById(request.user.sub);
  if (!user || Number(user.token_version) !== tokenVersion) {
    clearSessionCookies(reply);
    return reply.code(401).send({ error: 'Authentication required', code: 'UNAUTHORIZED' });
  }

  request.currentUser = {
    id: String(user.id),
    username: user.username,
    displayName: user.display_name,
    email: user.email ?? null,
    phone: user.phone ?? null,
    role: user.role,
    tokenVersion: Number(user.token_version),
  };
}

async function authMiddlewarePlugin(app) {
  app.decorateRequest('currentUser', null);
  app.decorate('authenticate', authenticateMiddleware);
  app.decorate('issueSessionCookies', (reply, user) => issueSessionCookies(app, reply, user));
  app.decorate('clearSessionCookies', clearSessionCookies);
}

authMiddlewarePlugin[Symbol.for('skip-override')] = true;

export default authMiddlewarePlugin;
