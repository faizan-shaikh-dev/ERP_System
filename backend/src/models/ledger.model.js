import { db } from '../db.js';

export function mapLedgerRow(row) {
  return {
    id: String(row.id),
    customerId: String(row.customer_id),
    entryDate: row.entry_date,
    entryType: row.entry_type,
    debitPaise: Number(row.debit_paise),
    creditPaise: Number(row.credit_paise),
    sourceType: row.source_type,
    sourceId: String(row.source_id),
    memo: row.memo,
    createdBy: row.created_by === null ? null : String(row.created_by),
    createdAt: row.created_at,
  };
}

export const ledgerModel = {
  async appendEntry({
    customerId,
    entryDate,
    entryType,
    debitPaise = 0,
    creditPaise = 0,
    sourceType,
    sourceId,
    memo = null,
    createdBy = null,
  }, executor) {
    const [result] = await executor.execute(
      `INSERT INTO account_ledger
        (customer_id, entry_date, entry_type, debit_paise, credit_paise, source_type, source_id, memo, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [customerId, entryDate, entryType, debitPaise, creditPaise, sourceType, sourceId, memo, createdBy],
    );
    return String(result.insertId);
  },

  async getCustomerBalancePaise(customerId, executor = db) {
    const [[row]] = await executor.execute(
      `SELECT CAST(COALESCE(SUM(debit_paise), 0) AS SIGNED) - CAST(COALESCE(SUM(credit_paise), 0) AS SIGNED) AS balance_paise
       FROM account_ledger
       WHERE customer_id = ?`,
      [customerId],
    );
    return Number(row.balance_paise);
  },
};
