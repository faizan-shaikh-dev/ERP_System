import { config } from '../config.js';
import { CSRF_COOKIE, CSRF_HEADER, tokensEqual } from './auth.middleware.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export async function verifyOriginMiddleware(request, reply) {
  if (!MUTATING_METHODS.has(request.method)) return;

  const fetchSite = request.headers['sec-fetch-site'];
  if (fetchSite === 'cross-site') {
    return reply.code(403).send({ error: 'Cross-site request blocked', code: 'CSRF_BLOCKED' });
  }

  const origin = request.headers.origin;
  if (origin && !config.allowedOrigins.includes(origin)) {
    return reply.code(403).send({ error: 'Request origin is not allowed', code: 'CSRF_ORIGIN_MISMATCH' });
  }
}

export async function verifyCsrfMiddleware(request, reply) {
  if (!MUTATING_METHODS.has(request.method)) return;

  await verifyOriginMiddleware(request, reply);
  if (reply.sent) return;

  const cookieToken = request.cookies?.[CSRF_COOKIE];
  const headerToken = request.headers[CSRF_HEADER];
  if (!tokensEqual(cookieToken, headerToken)) {
    return reply.code(403).send({ error: 'Invalid or missing CSRF token', code: 'CSRF_INVALID' });
  }
}

async function csrfMiddlewarePlugin(app) {
  app.decorate('verifyOrigin', verifyOriginMiddleware);
  app.decorate('verifyCsrf', verifyCsrfMiddleware);
}

csrfMiddlewarePlugin[Symbol.for('skip-override')] = true;

export default csrfMiddlewarePlugin;
