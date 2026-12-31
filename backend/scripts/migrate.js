import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, '../../db/migrations');
const lockName = `erp_migrations_${config.database.name}`;

function normalizeLineEndings(sql) {
  return sql.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function sha256(content) {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function splitSqlStatements(sql) {
  const statements = [];
  let delimiter = ';';
  let current = '';
  let quote = null;
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Handle DELIMITER directive at start of a line outside quotes
    if (!quote && (i === 0 || sql[i - 1] === '\n')) {
      const lineEnd = sql.indexOf('\n', i);
      const rawLine = lineEnd === -1 ? sql.slice(i) : sql.slice(i, lineEnd);
      const match = rawLine.match(/^\s*DELIMITER\s+(\S+)\s*$/i);
      if (match) {
        delimiter = match[1];
        i = lineEnd === -1 ? sql.length : lineEnd + 1;
        continue;
      }
    }

    // Handle comments outside quotes
    if (!quote) {
      if (ch === '-' && next === '-' && (sql[i + 2] === ' ' || sql[i + 2] === '\t' || sql[i + 2] === '\n' || i + 2 >= sql.length)) {
        const lineEnd = sql.indexOf('\n', i);
        i = lineEnd === -1 ? sql.length : lineEnd + 1;
        continue;
      }
      if (ch === '#') {
        const lineEnd = sql.indexOf('\n', i);
        i = lineEnd === -1 ? sql.length : lineEnd + 1;
        continue;
      }
      if (ch === '/' && next === '*') {
        const commentEnd = sql.indexOf('*/', i + 2);
        if (commentEnd === -1) {
          throw new Error('Unterminated block comment in migration SQL');
        }
        i = commentEnd + 2;
        continue;
      }
    }

    // Handle string / identifier quotes
    if (quote) {
      current += ch;
      if (ch === '\\' && quote !== '`' && i + 1 < sql.length) {
        current += sql[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) {
        if (sql[i + 1] === quote) {
          current += sql[i + 1];
          i += 2;
          continue;
        }
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === '\'' || ch === '"' || ch === '`') {
      quote = ch;
      current += ch;
      i += 1;
      continue;
    }

    // Handle delimiter match
    if (sql.startsWith(delimiter, i)) {
      const trimmed = current.trim();
      if (trimmed) {
        statements.push(trimmed);
      }
      current = '';
      i += delimiter.length;
      continue;
    }

    current += ch;
    i += 1;
  }

  const trailing = current.trim();
  if (trailing) {
    statements.push(trailing);
  }
  return statements;
}

async function loadMigrations() {
  const entries = await readdir(migrationsDir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const migrations = [];
  for (const filename of files) {
    const fullPath = path.join(migrationsDir, filename);
    const raw = await readFile(fullPath, 'utf8');
    const sql = normalizeLineEndings(raw);
    migrations.push({
      version: filename,
      sql,
      checksum: sha256(sql),
    });
  }
  return migrations;
}

async function ensureTrackingTable(connection) {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version      VARCHAR(128) NOT NULL PRIMARY KEY,
      checksum     CHAR(64) NOT NULL,
      applied_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      applied_mode VARCHAR(16) NOT NULL DEFAULT 'applied',
      CONSTRAINT ck_schema_migrations_mode CHECK (applied_mode IN ('applied', 'baseline'))
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  `);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  if (args.length === 0) return { mode: 'apply' };
  if (args.length === 1 && args[0] === '--status') return { mode: 'status' };
  if (args[0] === '--baseline') {
    if (args.length !== 2 || !args[1]) {
      throw new Error('Usage: node scripts/migrate.js --baseline <migration_filename>');
    }
    return { mode: 'baseline', targetVersion: args[1] };
  }
  throw new Error(`Unknown arguments: ${args.join(' ')}. Supported: (none), --status, --baseline <filename>`);
}

async function main() {
  const { mode, targetVersion } = parseArgs(process.argv);
  const migrations = await loadMigrations();
  const migrationMap = new Map(migrations.map((m) => [m.version, m]));

  const connection = await mysql.createConnection({
    host: config.database.host,
    port: config.database.port,
    database: config.database.name,
    user: config.database.user,
    password: config.database.password,
    charset: 'utf8mb4',
    dateStrings: true,
    multipleStatements: false,
  });

  let lockAcquired = false;
  try {
    const [[lockRow]] = await connection.query('SELECT GET_LOCK(?, 10) AS acquired', [lockName]);
    if (Number(lockRow.acquired) !== 1) {
      throw new Error(`Could not acquire migration lock "${lockName}". Another migration may be running.`);
    }
    lockAcquired = true;

    await ensureTrackingTable(connection);

    const [appliedRows] = await connection.query(
      'SELECT version, checksum, applied_at, applied_mode FROM schema_migrations ORDER BY version ASC',
    );
    const appliedMap = new Map(appliedRows.map((row) => [row.version, row]));

    // Verify integrity of all previously applied migrations
    const mismatches = [];
    for (const row of appliedRows) {
      const disk = migrationMap.get(row.version);
      if (!disk) {
        mismatches.push(`${row.version}: missing on disk`);
      } else if (disk.checksum !== row.checksum) {
        mismatches.push(`${row.version}: checksum mismatch (db=${row.checksum.slice(0, 12)}, disk=${disk.checksum.slice(0, 12)})`);
      }
    }

    if (mode === 'status') {
      console.log(`Database: ${config.database.name}`);
      if (migrations.length === 0) {
        console.log('No migration files found.');
        return;
      }
      for (const m of migrations) {
        const applied = appliedMap.get(m.version);
        if (!applied) {
          console.log(`[PENDING]  ${m.version}`);
        } else if (applied.checksum !== m.checksum) {
          console.log(`[MODIFIED] ${m.version} (applied ${applied.applied_at}, mode=${applied.applied_mode})`);
        } else {
          console.log(`[APPLIED]  ${m.version} (applied ${applied.applied_at}, mode=${applied.applied_mode})`);
        }
      }
      for (const row of appliedRows) {
        if (!migrationMap.has(row.version)) {
          console.log(`[MISSING]  ${row.version} (applied ${row.applied_at}, mode=${row.applied_mode})`);
        }
      }
      if (mismatches.length > 0) {
        throw new Error(`Migration integrity check failed:\n- ${mismatches.join('\n- ')}`);
      }
      return;
    }

    if (mismatches.length > 0) {
      throw new Error(`Migration integrity check failed:\n- ${mismatches.join('\n- ')}`);
    }

    if (mode === 'baseline') {
      if (!migrationMap.has(targetVersion)) {
        throw new Error(`Migration file not found: ${targetVersion}`);
      }
      const targetIndex = migrations.findIndex((m) => m.version === targetVersion);
      const toBaseline = migrations.slice(0, targetIndex + 1).filter((m) => !appliedMap.has(m.version));
      if (toBaseline.length === 0) {
        console.log(`Nothing to baseline; ${targetVersion} is already recorded.`);
        return;
      }
      for (const m of toBaseline) {
        await connection.execute(
          'INSERT INTO schema_migrations (version, checksum, applied_mode) VALUES (?, ?, \'baseline\')',
          [m.version, m.checksum],
        );
        console.log(`Baselined ${m.version}`);
      }
      return;
    }

    const pending = migrations.filter((m) => !appliedMap.has(m.version));
    if (pending.length === 0) {
      console.log('Database schema is up to date. No pending migrations.');
      return;
    }

    for (const m of pending) {
      const statements = splitSqlStatements(m.sql);
      if (statements.length === 0) {
        throw new Error(`Migration ${m.version} contains no SQL statements.`);
      }
      console.log(`Applying ${m.version} (${statements.length} statement${statements.length === 1 ? '' : 's'})...`);
      for (const statement of statements) {
        await connection.query(statement);
      }
      await connection.execute(
        'INSERT INTO schema_migrations (version, checksum, applied_mode) VALUES (?, ?, \'applied\')',
        [m.version, m.checksum],
      );
      console.log(`Applied ${m.version}`);
    }
  } finally {
    if (lockAcquired) {
      await connection.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
    }
    await connection.end();
  }
}

main().catch((error) => {
  console.error(`Migration failed: ${error.message}`);
  process.exitCode = 1;
});
