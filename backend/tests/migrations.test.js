import assert from 'node:assert/strict';
import test from 'node:test';
import { createTempDatabase, runMigrate } from './helpers/test-env.js';

test('migrations apply cleanly, are idempotent, detect tampering, and install ledger triggers', async () => {
  const tempDb = await createTempDatabase('erp_mig_test');
  try {
    // 1. Fresh apply
    const firstRun = runMigrate(tempDb.dbName);
    assert.match(firstRun, /Applied 001_initial_schema\.sql/);
    assert.match(firstRun, /Applied 002_ledger_and_core_constraints\.sql/);
    assert.match(firstRun, /Applied 003_milk_water_support\.sql/);
    assert.match(firstRun, /Applied 004_admin_account_and_recovery\.sql/);

    // 2. Status reports applied
    const statusOutput = runMigrate(tempDb.dbName, ['--status']);
    assert.match(statusOutput, /\[APPLIED\]\s+001_initial_schema\.sql/);
    assert.match(statusOutput, /\[APPLIED\]\s+002_ledger_and_core_constraints\.sql/);
    assert.match(statusOutput, /\[APPLIED\]\s+003_milk_water_support\.sql/);
    assert.match(statusOutput, /\[APPLIED\]\s+004_admin_account_and_recovery\.sql/);

    // 3. Re-run is a safe no-op
    const secondRun = runMigrate(tempDb.dbName);
    assert.match(secondRun, /up to date/i);

    // 4. Append-only triggers block UPDATE & DELETE on account_ledger
    await tempDb.adminConn.query(`USE \`${tempDb.dbName}\``);
    const [cust] = await tempDb.adminConn.execute(
      'INSERT INTO customers (account_number, name) VALUES (?, ?)',
      ['M001', 'मधुकर टेस्ट'],
    );
    const [led] = await tempDb.adminConn.execute(
      'INSERT INTO account_ledger (customer_id, entry_date, entry_type, debit_paise, source_type, source_id) VALUES (?, CURDATE(), \'invoice\', 5000, \'invoice\', 1)',
      [cust.insertId],
    );
    await assert.rejects(
      () => tempDb.adminConn.execute('UPDATE account_ledger SET debit_paise = 1 WHERE id = ?', [led.insertId]),
      /append-only/i,
    );
    await assert.rejects(
      () => tempDb.adminConn.execute('DELETE FROM account_ledger WHERE id = ?', [led.insertId]),
      /append-only/i,
    );

    // 5. Tampering with schema_migrations checksum causes runner to fail loudly
    await tempDb.adminConn.execute(
      'UPDATE schema_migrations SET checksum = ? WHERE version = ?',
      ['0'.repeat(64), '001_initial_schema.sql'],
    );
    assert.throws(
      () => runMigrate(tempDb.dbName),
      /checksum mismatch/i,
    );
  } finally {
    await tempDb.drop();
  }
});
