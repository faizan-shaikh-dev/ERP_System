function buildRateLimitError(_request, context) {
  return {
    statusCode: 429,
    error: 'Too many requests',
    code: 'RATE_LIMITED',
    retryAfterSeconds: Math.ceil(context.ttl / 1000),
    message: 'Too many requests',
  };
}

export const GLOBAL_RATE_LIMIT = Object.freeze({
  max: 120,
  timeWindow: '1 minute',
  addHeadersOnExceeding: {
    'x-ratelimit-limit': true,
    'x-ratelimit-remaining': true,
    'x-ratelimit-reset': true,
  },
  addHeaders: {
    'x-ratelimit-limit': true,
    'x-ratelimit-remaining': true,
    'x-ratelimit-reset': true,
    'retry-after': true,
  },
  errorResponseBuilder: buildRateLimitError,
});

// Route-level rate limit presets.
// Note: use a shared Redis store via @fastify/rate-limit before scaling to multiple API instances.
export const routeRateLimits = Object.freeze({
  health: Object.freeze({ max: 60, timeWindow: '1 minute' }),
  authLogin: Object.freeze({ max: 8, timeWindow: '15 minutes' }),
  authPasswordChange: Object.freeze({ max: 10, timeWindow: '15 minutes' }),
  authRecovery: Object.freeze({ max: 5, timeWindow: '15 minutes' }),
  authSession: Object.freeze({ max: 30, timeWindow: '1 minute' }),
  read: Object.freeze({ max: 120, timeWindow: '1 minute' }),
  write: Object.freeze({ max: 60, timeWindow: '1 minute' }),
});

export function protectedRead(app, { schema, rateLimit = routeRateLimits.read } = {}) {
  return {
    schema,
    config: { rateLimit },
    preHandler: [app.authenticate],
  };
}

export function protectedWrite(app, { schema, rateLimit = routeRateLimits.write } = {}) {
  return {
    schema,
    config: { rateLimit },
    preHandler: [app.authenticate, app.verifyCsrf],
  };
}
