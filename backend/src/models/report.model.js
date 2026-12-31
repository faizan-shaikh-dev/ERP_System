import { db } from '../db.js';
import { escapeLike } from '../lib/validation.js';

export const reportModel = {
  async getBalanceList({ distributorId, search, nonZeroOnly, limit, offset }, executor = db) {
    const whereConditions = [];
    const params = [];

    if (distributorId) {
      whereConditions.push('c.distributor_id = ?');
      params.push(distributorId);
    }
    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      whereConditions.push(
        '(c.name LIKE ? ESCAPE \'\\\\\' OR c.account_number LIKE ? ESCAPE \'\\\\\' OR c.contact_phone LIKE ? ESCAPE \'\\\\\')',
      );
      params.push(pattern, pattern, pattern);
    }

    const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';
    const havingClause = nonZeroOnly ? 'HAVING balance_paise <> 0' : '';

    const baseSubquery = `
      SELECT c.id AS customer_id,
             c.account_number,
             c.name AS customer_name,
             c.distributor_id,
             d.name AS distributor_name,
             c.contact_phone,
             c.is_active,
             CAST(COALESCE(SUM(l.debit_paise), 0) AS SIGNED) AS total_debit_paise,
             CAST(COALESCE(SUM(l.credit_paise), 0) AS SIGNED) AS total_credit_paise,
             CAST(COALESCE(SUM(l.debit_paise), 0) AS SIGNED) - CAST(COALESCE(SUM(l.credit_paise), 0) AS SIGNED) AS balance_paise
      FROM customers c
      LEFT JOIN distributors d ON d.id = c.distributor_id
      LEFT JOIN account_ledger l ON l.customer_id = c.id
      ${whereClause}
      GROUP BY c.id, c.account_number, c.name, c.distributor_id, d.name, c.contact_phone, c.is_active
      ${havingClause}
    `;

    const [[summaryRow]] = await executor.query(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN balance_paise > 0 THEN balance_paise ELSE 0 END), 0) AS total_receivable_paise,
              COALESCE(SUM(CASE WHEN balance_paise < 0 THEN -balance_paise ELSE 0 END), 0) AS total_advance_paise,
              COALESCE(SUM(balance_paise), 0) AS net_balance_paise
       FROM (${baseSubquery}) AS balances`,
      params,
    );

    const [rows] = await executor.query(
      `SELECT * FROM (${baseSubquery}) AS balances
       ORDER BY balance_paise DESC, customer_name ASC, customer_id ASC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    return {
      rows,
      total: Number(summaryRow.total),
      summary: {
        totalReceivablePaise: Number(summaryRow.total_receivable_paise),
        totalAdvancePaise: Number(summaryRow.total_advance_paise),
        netBalancePaise: Number(summaryRow.net_balance_paise),
      },
    };
  },

  async getCustomerOpeningBalance(customerId, fromDate, executor = db) {
    if (!fromDate) return 0;
    const [[row]] = await executor.execute(
      `SELECT CAST(COALESCE(SUM(debit_paise), 0) AS SIGNED) - CAST(COALESCE(SUM(credit_paise), 0) AS SIGNED) AS opening_balance_paise
       FROM account_ledger
       WHERE customer_id = ? AND entry_date < ?`,
      [customerId, fromDate],
    );
    return Number(row.opening_balance_paise);
  },

  async getCustomerStatementEntries({ customerId, fromDate, toDate }, executor = db) {
    const conditions = ['customer_id = ?'];
    const params = [customerId];

    if (fromDate) {
      conditions.push('entry_date >= ?');
      params.push(fromDate);
    }
    if (toDate) {
      conditions.push('entry_date <= ?');
      params.push(toDate);
    }

    const [rows] = await executor.execute(
      `SELECT id, customer_id, entry_date, entry_type, debit_paise, credit_paise,
              source_type, source_id, memo, created_at
       FROM account_ledger
       WHERE ${conditions.join(' AND ')}
       ORDER BY entry_date ASC, id ASC`,
      params,
    );
    return rows;
  },

  async getPaidBills({ distributorId, customerId, fromDate, toDate, limit, offset }, executor = db) {
    const conditions = ['i.status = \'posted\'', 'i.total_paise > 0'];
    const params = [];

    if (distributorId) {
      conditions.push('c.distributor_id = ?');
      params.push(distributorId);
    }
    if (customerId) {
      conditions.push('i.customer_id = ?');
      params.push(customerId);
    }
    if (fromDate) {
      conditions.push('i.invoice_date >= ?');
      params.push(fromDate);
    }
    if (toDate) {
      conditions.push('i.invoice_date <= ?');
      params.push(toDate);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const baseSubquery = `
      SELECT i.id AS invoice_id,
             i.bill_number,
             i.invoice_date,
             i.customer_id,
             c.account_number AS customer_account_number,
             c.name AS customer_name,
             c.distributor_id,
             d.name AS distributor_name,
             i.total_paise,
             COALESCE(SUM(CASE WHEN p.status = 'posted' THEN p.amount_paise ELSE 0 END), 0) AS paid_paise,
             MAX(CASE WHEN p.status = 'posted' THEN p.payment_date ELSE NULL END) AS last_payment_date
      FROM invoices i
      JOIN customers c ON c.id = i.customer_id
      LEFT JOIN distributors d ON d.id = c.distributor_id
      LEFT JOIN payments p ON p.invoice_id = i.id
      ${whereClause}
      GROUP BY i.id, i.bill_number, i.invoice_date, i.customer_id, c.account_number,
               c.name, c.distributor_id, d.name, i.total_paise
      HAVING paid_paise >= i.total_paise
    `;

    const [[countRow]] = await executor.query(
      `SELECT COUNT(*) AS total, COALESCE(SUM(total_paise), 0) AS total_billed_paise
       FROM (${baseSubquery}) AS paid_bills`,
      params,
    );
    const [rows] = await executor.query(
      `SELECT * FROM (${baseSubquery}) AS paid_bills
       ORDER BY invoice_date DESC, invoice_id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    return {
      rows,
      total: Number(countRow.total),
      totalBilledPaise: Number(countRow.total_billed_paise),
    };
  },

  async getDeliverySheet({ deliveryDate, distributorId }, executor = db) {
    const conditions = ['dr.delivery_date = ?'];
    const params = [deliveryDate];

    if (distributorId) {
      conditions.push('dr.distributor_id = ?');
      params.push(distributorId);
    }

    const [runs] = await executor.execute(
      `SELECT dr.id, dr.run_number, dr.distributor_id, d.name AS distributor_name,
              dr.delivery_date, dr.van_number_snapshot, dr.status, dr.notes
       FROM delivery_runs dr
       JOIN distributors d ON d.id = dr.distributor_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY d.name ASC, dr.id ASC`,
      params,
    );

    if (runs.length === 0) return [];

    const runIds = runs.map((r) => r.id);
    const placeholders = runIds.map(() => '?').join(', ');
    const [stops] = await executor.execute(
      `SELECT ds.id, ds.delivery_run_id, ds.customer_id, c.account_number AS customer_account_number,
              ds.invoice_id, i.bill_number AS invoice_bill_number,
              ds.stop_number, ds.customer_name_snapshot, ds.address_snapshot, ds.contact_snapshot,
              ds.delivered_quantity, ds.milk_quantity, ds.empty_cans_returned, ds.cash_collected_paise,
              ds.status, ds.notes,
              (
                SELECT CAST(COALESCE(SUM(l.debit_paise), 0) AS SIGNED) - CAST(COALESCE(SUM(l.credit_paise), 0) AS SIGNED)
                FROM account_ledger l
                WHERE l.customer_id = ds.customer_id
              ) AS customer_balance_paise
       FROM delivery_stops ds
       JOIN customers c ON c.id = ds.customer_id
       LEFT JOIN invoices i ON i.id = ds.invoice_id
       WHERE ds.delivery_run_id IN (${placeholders})
       ORDER BY ds.delivery_run_id ASC, ds.stop_number ASC, ds.id ASC`,
      runIds,
    );

    const stopsByRun = new Map();
    for (const stop of stops) {
      const key = String(stop.delivery_run_id);
      if (!stopsByRun.has(key)) stopsByRun.set(key, []);
      stopsByRun.get(key).push(stop);
    }

    return runs.map((run) => ({
      run,
      stops: stopsByRun.get(String(run.id)) ?? [],
    }));
  },
};
