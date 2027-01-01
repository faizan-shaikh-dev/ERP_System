import { db } from '../db.js';
import { escapeLike } from '../lib/validation.js';

const PAYMENT_SELECT = `
  p.id, p.receipt_number, p.customer_id, c.name AS customer_name, c.account_number AS customer_account_number,
  p.invoice_id, i.bill_number AS invoice_bill_number,
  p.payment_date, p.amount_paise, p.method, p.reference, p.notes, p.status,
  p.created_by, p.reversed_at, p.reversed_by, p.reversal_reason, p.created_at
`;

export function mapPaymentRow(row) {
  return {
    id: String(row.id),
    receiptNumber: row.receipt_number,
    customerId: String(row.customer_id),
    customerName: row.customer_name,
    customerAccountNumber: row.customer_account_number,
    invoiceId: row.invoice_id === null ? null : String(row.invoice_id),
    invoiceBillNumber: row.invoice_bill_number ?? null,
    paymentDate: row.payment_date,
    amountPaise: Number(row.amount_paise),
    method: row.method,
    reference: row.reference,
    notes: row.notes,
    status: row.status,
    createdBy: row.created_by === null ? null : String(row.created_by),
    reversedAt: row.reversed_at,
    reversedBy: row.reversed_by === null ? null : String(row.reversed_by),
    reversalReason: row.reversal_reason,
    createdAt: row.created_at,
  };
}

export const paymentModel = {
  async list({ search, distributorId, customerId, invoiceId, status, method, fromDate, toDate, limit, offset }, executor = db) {
    const conditions = [];
    const params = [];

    if (distributorId) {
      conditions.push('c.distributor_id = ?');
      params.push(distributorId);
    }
    if (customerId) {
      conditions.push('p.customer_id = ?');
      params.push(customerId);
    }
    if (invoiceId) {
      conditions.push('p.invoice_id = ?');
      params.push(invoiceId);
    }
    if (status) {
      conditions.push('p.status = ?');
      params.push(status);
    }
    if (method) {
      conditions.push('p.method = ?');
      params.push(method);
    }
    if (fromDate) {
      conditions.push('p.payment_date >= ?');
      params.push(fromDate);
    }
    if (toDate) {
      conditions.push('p.payment_date <= ?');
      params.push(toDate);
    }
    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      conditions.push(
        '(p.receipt_number LIKE ? ESCAPE \'\\\\\' OR c.name LIKE ? ESCAPE \'\\\\\' OR c.account_number LIKE ? ESCAPE \'\\\\\' OR p.reference LIKE ? ESCAPE \'\\\\\')',
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [[countRow]] = await executor.query(
      `SELECT COUNT(*) AS total
       FROM payments p
       JOIN customers c ON c.id = p.customer_id
       ${whereClause}`,
      params,
    );
    const [rows] = await executor.query(
      `SELECT ${PAYMENT_SELECT}
       FROM payments p
       JOIN customers c ON c.id = p.customer_id
       LEFT JOIN invoices i ON i.id = p.invoice_id
       ${whereClause}
       ORDER BY p.payment_date DESC, p.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    return { rows, total: Number(countRow.total) };
  },

  async findById(id, executor = db) {
    const [rows] = await executor.execute(
      `SELECT ${PAYMENT_SELECT}
       FROM payments p
       JOIN customers c ON c.id = p.customer_id
       LEFT JOIN invoices i ON i.id = p.invoice_id
       WHERE p.id = ?
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findByIdForUpdate(id, executor) {
    const [rows] = await executor.execute(
      `SELECT ${PAYMENT_SELECT}
       FROM payments p
       JOIN customers c ON c.id = p.customer_id
       LEFT JOIN invoices i ON i.id = p.invoice_id
       WHERE p.id = ?
       LIMIT 1
       FOR UPDATE OF p`,
      [id],
    );
    return rows[0] ?? null;
  },

  async create(data, executor) {
    const [result] = await executor.execute(
      `INSERT INTO payments
        (receipt_number, customer_id, invoice_id, payment_date, amount_paise, method, reference, notes, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'posted', ?)`,
      [
        data.receiptNumber,
        data.customerId,
        data.invoiceId,
        data.paymentDate,
        data.amountPaise,
        data.method,
        data.reference,
        data.notes,
        data.createdBy,
      ],
    );
    return String(result.insertId);
  },

  async markReversed(id, reversedBy, reason, executor) {
    await executor.execute(
      `UPDATE payments
       SET status = 'reversed', reversed_at = CURRENT_TIMESTAMP(6), reversed_by = ?, reversal_reason = ?
       WHERE id = ?`,
      [reversedBy, reason, id],
    );
  },
};
