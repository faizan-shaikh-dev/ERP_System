import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { AppError, mapDatabaseError, serializeErrorForLog } from './lib/errors.js';
import authMiddleware, {
  JWT_AUDIENCE,
  JWT_ISSUER,
  SESSION_COOKIE,
} from './middlewares/auth.middleware.js';
import csrfMiddleware from './middlewares/csrf.middleware.js';
import { GLOBAL_RATE_LIMIT } from './middlewares/rate-limit.middleware.js';
import authRoutes from './routes/auth.routes.js';
import customerRoutes from './routes/customer.routes.js';
import deliveryRoutes from './routes/delivery.routes.js';
import distributorRoutes from './routes/distributor.routes.js';
import healthRoutes from './routes/health.routes.js';
import invoiceRoutes from './routes/invoice.routes.js';
import orderRoutes from './routes/order.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import productRoutes from './routes/product.routes.js';
import reportRoutes from './routes/report.routes.js';

const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";
const SPA_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
});

function isApiPath(rawUrl) {
  const pathname = (rawUrl || '/').split('?')[0];
  return pathname === '/api' || pathname.startsWith('/api/');
}

function sendStaticFile(request, reply, staticRoot) {
  const rawPathname = (request.url || '/').split('?')[0];
  let pathname;
  try {
    pathname = decodeURIComponent(rawPathname);
  } catch {
    return reply.code(400).send({ error: 'Invalid URL path', code: 'BAD_REQUEST' });
  }

  // Block dotfiles and backslashes
  if (pathname.includes('\\') || pathname.split('/').some((seg) => seg.startsWith('.') && seg.length > 1)) {
    return reply.code(404).send({ error: 'Not found', code: 'NOT_FOUND' });
  }

  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const resolved = path.resolve(staticRoot, relative);
  if (resolved !== staticRoot && !resolved.startsWith(staticRoot + path.sep)) {
    return reply.code(404).send({ error: 'Not found', code: 'NOT_FOUND' });
  }

  let filePath = null;
  if (existsSync(resolved) && statSync(resolved).isFile()) {
    filePath = resolved;
  } else if (!path.extname(relative)) {
    const indexPath = path.join(staticRoot, 'index.html');
    if (existsSync(indexPath) && statSync(indexPath).isFile()) {
      filePath = indexPath;
    }
  }

  if (!filePath) {
    return reply.code(404).send({ error: 'Not found', code: 'NOT_FOUND' });
  }

  const ext = path.extname(filePath).toLowerCase();
  const isAsset = filePath.startsWith(path.join(staticRoot, 'assets') + path.sep);
  reply.header('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
  reply.header('Content-Security-Policy', SPA_CSP);
  reply.header('Cache-Control', isAsset ? 'public, max-age=31536000, immutable' : 'no-store');
  if (!isAsset) {
    reply.header('Pragma', 'no-cache');
  }
  return reply.code(200).send(readFileSync(filePath));
}

export async function buildApp(options = {}) {
  const app = Fastify({
    genReqId: () => randomUUID(),
    logger: options.logger ?? {
      level: config.nodeEnv === 'production' ? 'info' : 'debug',
      redact: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-csrf-token"]',
        'res.headers["set-cookie"]',
        'req.body.password',
        'req.body.currentPassword',
        'req.body.newPassword',
        'req.body.otp',
        'req.body.recoveryCode',
        'req.body.reference',
      ],
    },
    bodyLimit: 1024 * 1024,
    trustProxy: config.trustProxy,
    requestTimeout: config.requestTimeoutMs,
    connectionTimeout: config.requestTimeoutMs,
    keepAliveTimeout: config.keepAliveTimeoutMs,
    ajv: {
      customOptions: {
        removeAdditional: false,
      },
    },
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
      },
    },
    referrerPolicy: { policy: 'no-referrer' },
    crossOriginResourcePolicy: { policy: 'same-site' },
    hsts: config.nodeEnv === 'production'
      ? { maxAge: 31536000, includeSubDomains: true }
      : false,
  });
  await app.register(cookie);
  await app.register(jwt, {
    secret: config.authSecret,
    cookie: { cookieName: SESSION_COOKIE, signed: false },
    sign: {
      algorithm: 'HS256',
      iss: JWT_ISSUER,
      aud: JWT_AUDIENCE,
    },
    verify: {
      algorithms: ['HS256'],
      allowedIss: JWT_ISSUER,
      allowedAud: JWT_AUDIENCE,
    },
  });
  const allowedOriginSet = new Set(config.allowedOrigins);
  await app.register(cors, {
    origin: (origin, cb) => {
      // Allow non-browser or same-origin requests without an Origin header.
      if (!origin) return cb(null, true);
      if (allowedOriginSet.has(origin)) return cb(null, true);
      return cb(null, false);
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  });
  await app.register(rateLimit, GLOBAL_RATE_LIMIT);

  // Prevent browsers/proxies from caching API auth or financial responses.
  app.addHook('onSend', async (request, reply, payload) => {
    if (!config.serveStatic || isApiPath(request.url)) {
      reply.header('Content-Security-Policy', API_CSP);
      reply.header('Cache-Control', 'no-store');
      reply.header('Pragma', 'no-cache');
    }
    return payload;
  });

  // Register global error/404 handlers before route plugins so all child scopes inherit them.
  app.setNotFoundHandler((request, reply) => {
    if (
      config.serveStatic &&
      (request.method === 'GET' || request.method === 'HEAD') &&
      !isApiPath(request.url)
    ) {
      return sendStaticFile(request, reply, config.staticDir);
    }
    return reply.code(404).send({ error: 'Route not found', code: 'NOT_FOUND' });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({ error: error.message, code: error.code });
    }

    if (error.validation) {
      return reply.code(400).send({
        error: 'Invalid request data',
        code: 'VALIDATION_ERROR',
        details: error.validation.map((item) => item.message),
      });
    }

    const dbError = mapDatabaseError(error);
    if (dbError) {
      request.log.warn({ err: error }, 'Database constraint error');
      return reply.code(dbError.statusCode).send({ error: dbError.message, code: dbError.code });
    }

    if (error.statusCode === 429) {
      return reply.code(429).send({
        error: 'Too many requests',
        code: 'RATE_LIMITED',
        retryAfterSeconds: error.retryAfterSeconds ?? undefined,
      });
    }

    const statusCode = error.statusCode && error.statusCode < 500 ? error.statusCode : 500;
    const safeError = serializeErrorForLog(error);
    const errorTag = safeError.code ?? safeError.name;
    const errorDetail = safeError.sqlMessage ?? safeError.message;
    request.log.error(
      {
        requestId: request.id,
        method: request.method,
        path: (request.url || '/').split('?')[0],
        statusCode,
        error: safeError,
      },
      `Request failed [${errorTag}]: ${errorDetail}`,
    );
    return reply.code(statusCode).send({
      error: statusCode === 500 ? 'Internal server error' : error.message,
      code: statusCode === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
    });
  });

  // Route middlewares
  await app.register(authMiddleware);
  await app.register(csrfMiddleware);

  // Routes
  await app.register(healthRoutes);
  await app.register(authRoutes, { loginThrottle: options.loginThrottle });
  await app.register(distributorRoutes);
  await app.register(customerRoutes);
  await app.register(productRoutes);
  await app.register(orderRoutes);
  await app.register(invoiceRoutes);
  await app.register(paymentRoutes);
  await app.register(deliveryRoutes);
  await app.register(reportRoutes);

  return app;
}
