import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const backendRoot = path.resolve(__dirname, '../..');

function readDbConnectionSettings() {
  let fileEnv = {};
  try {
    fileEnv = dotenv.parse(readFileSync(path.join(backendRoot, '.env'), 'utf8'));
  } catch {
    // Allow running purely from process.env in CI
  }
  return {
    host: process.env.DB_HOST ?? fileEnv.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? fileEnv.DB_PORT ?? '3306'),
    user: process.env.DB_USER ?? fileEnv.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? fileEnv.DB_PASSWORD ?? '',
  };
}

export function parseCookies(setCookieHeader) {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const map = {};
  for (const raw of list) {
    const pair = raw.split(';')[0];
    const eq = pair.indexOf('=');
    if (eq > 0) map[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
  }
  return map;
}

export function buildCookieHeader(cookies) {
  return Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
}

export async function createTempDatabase(prefix = 'erp_system_test') {
  const dbName = `${prefix}_${randomBytes(4).toString('hex')}`;
  const connSettings = readDbConnectionSettings();
  const adminConn = await mysql.createConnection(connSettings);

  await adminConn.query(`CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);

  return {
    dbName,
    adminConn,
    async drop() {
      await adminConn.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
      await adminConn.end();
    },
  };
}

export function runMigrate(dbName, args = []) {
  return execFileSync(process.execPath, ['scripts/migrate.js', ...args], {
    cwd: backendRoot,
    env: { ...process.env, DB_NAME: dbName },
    encoding: 'utf8',
    stdio: 'pipe',
  });
}

export async function setupAppTestEnv({ prefix = 'erp_system_test', loginThrottle } = {}) {
  const tempDb = await createTempDatabase(prefix);
  let closeDatabaseFn = null;
  let app = null;

  try {
    process.env.DB_NAME = tempDb.dbName;
    runMigrate(tempDb.dbName);

    const { config } = await import('../../src/config.js');
    assert.equal(config.database.name, tempDb.dbName, 'Refusing to run tests outside temp database');
    const { db, closeDatabase } = await import('../../src/db.js');
    const [[activeDb]] = await db.query('SELECT DATABASE() AS db');
    assert.equal(activeDb.db, tempDb.dbName, 'Refusing to run tests against non-temp MySQL database');
    const { buildApp } = await import('../../src/app.js');
    closeDatabaseFn = closeDatabase;

    const adminPassword = 'TestAdminPassword#123';
    const adminHash = await argon2.hash(adminPassword, { type: argon2.argon2id });
    await db.execute(
      'INSERT INTO app_users (username, display_name, password_hash, role, is_active) VALUES (?, ?, ?, \'admin\', TRUE)',
      ['testadmin', 'Test Admin', adminHash],
    );

    app = await buildApp({ logger: false, loginThrottle });

    async function loginAsAdmin(password = adminPassword) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'testadmin', password },
      });
      if (res.statusCode !== 200) {
        throw new Error(`Expected admin login 200, got ${res.statusCode}: ${res.body}`);
      }
      const cookies = parseCookies(res.headers['set-cookie']);
      const cookieHeader = buildCookieHeader(cookies);
      return {
        res,
        body: res.json(),
        cookies,
        csrfToken: cookies.erp_csrf,
        readHeaders: { cookie: cookieHeader },
        authHeaders: {
          cookie: cookieHeader,
          'x-csrf-token': cookies.erp_csrf,
          origin: config.webOrigin,
        },
      };
    }

    return {
      app,
      db,
      config,
      dbName: tempDb.dbName,
      adminPassword,
      adminHash,
      loginAsAdmin,
      async teardown() {
        await app.close();
        await closeDatabase();
        await tempDb.drop();
      },
    };
  } catch (error) {
    if (app) await app.close().catch(() => {});
    if (closeDatabaseFn) await closeDatabaseFn().catch(() => {});
    await tempDb.drop().catch(() => {});
    throw error;
  }
}
