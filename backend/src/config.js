import dotenv from 'dotenv';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optionalBoolean(name, fallback = false) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`${name} must be "true" or "false"`);
}

function optionalPositiveInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
  return num;
}

function normalizeOrigin(value, name) {
  const trimmed = String(value ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error(`${name} cannot be empty`);
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${name} contains an invalid URL: ${trimmed}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${name} must use http:// or https://: ${trimmed}`);
  }
  return parsed.origin;
}

const nodeEnv = required('NODE_ENV', 'development');
const port = Number(required('PORT', '3000'));
const dbPort = Number(required('DB_PORT', '3306'));
const dbUser = required('DB_USER', 'root');
const dbSslEnabled = optionalBoolean('DB_SSL', false);
const dbSslCaPath = process.env.DB_SSL_CA?.trim() || null;
const authSecret = required('AUTH_SECRET');
const webOrigin = normalizeOrigin(required('WEB_ORIGIN', 'http://localhost:5173'), 'WEB_ORIGIN');
const extraCorsOrigins = (process.env.CORS_ORIGINS ?? '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean)
  .map((item) => normalizeOrigin(item, 'CORS_ORIGINS'));
const allowedOrigins = Object.freeze([...new Set([webOrigin, ...extraCorsOrigins])]);
const cookieDomain = process.env.COOKIE_DOMAIN?.trim() || null;
const trustProxy = optionalBoolean('TRUST_PROXY', false);
const bindHost = required('HOST', '127.0.0.1');
const serveStatic = optionalBoolean('SERVE_STATIC', false);
const staticDir = process.env.STATIC_DIR?.trim()
  ? path.resolve(process.env.STATIC_DIR.trim())
  : path.resolve(__dirname, '../../frontend/dist');

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port number');
}
if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
  throw new Error('DB_PORT must be a valid TCP port number');
}
if (authSecret.length < 32) {
  throw new Error('AUTH_SECRET must contain at least 32 characters');
}

// Fail fast on unsafe production settings.
if (nodeEnv === 'production') {
  if (/replace_with|changeme|example|placeholder/i.test(authSecret)) {
    throw new Error('Refusing to start in production with a placeholder AUTH_SECRET');
  }
  if (dbUser.toLowerCase() === 'root') {
    throw new Error('Refusing to start in production using MySQL root account; use a least-privilege DB_USER');
  }
  if (!allowedOrigins.every((origin) => origin.startsWith('https://'))) {
    throw new Error('Refusing to start in production with a non-HTTPS WEB_ORIGIN or CORS_ORIGINS');
  }
}

const dbSsl = dbSslEnabled
  ? Object.freeze({
      rejectUnauthorized: true,
      ...(dbSslCaPath ? { ca: readFileSync(dbSslCaPath, 'utf8') } : {}),
    })
  : undefined;

export const config = Object.freeze({
  nodeEnv,
  appName: required('APP_NAME', 'Madhukar Aqua ERP API'),
  authSecret,
  bindHost,
  port,
  webOrigin,
  allowedOrigins,
  cookieDomain,
  trustProxy,
  serveStatic,
  staticDir,
  requestTimeoutMs: optionalPositiveInt('REQUEST_TIMEOUT_MS', 30_000),
  keepAliveTimeoutMs: optionalPositiveInt('KEEP_ALIVE_TIMEOUT_MS', 65_000),
  database: Object.freeze({
    host: required('DB_HOST', '127.0.0.1'),
    port: dbPort,
    name: required('DB_NAME', 'erp_system'),
    user: dbUser,
    password: required('DB_PASSWORD'),
    connectionLimit: optionalPositiveInt('DB_POOL_SIZE', 10),
    connectTimeoutMs: optionalPositiveInt('DB_CONNECT_TIMEOUT_MS', 10_000),
    ssl: dbSsl,
  }),
  // Optional free SMTP (e.g., Gmail App Password or Brevo free tier) for Forgot Password Email OTP.
  smtp: Object.freeze({
    host: process.env.SMTP_HOST?.trim() || null,
    port: optionalPositiveInt('SMTP_PORT', 587),
    secure: optionalBoolean('SMTP_SECURE', false),
    user: process.env.SMTP_USER?.trim() || null,
    pass: process.env.SMTP_PASS || null,
    from: process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || null,
  }),
});
