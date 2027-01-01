import { db } from '../db.js';
import { escapeLike } from '../lib/validation.js';

const INVOICE_SELECT = `
  i.id, i.bill_number, i.customer_id, c.name AS customer_name, c.account_number AS customer_account_number,
  c.contact_phone AS customer_contact_phone,
  i.order_id, i.invoice_date, i.status, i.subtotal_paise, i.discount_type, i.discount_percent,
  i.discount_paise, i.tax_rate_percent, i.tax_paise, i.total_paise, i.notes,
  i.created_by, i.voided_at, i.voided_by, i.void_reason, i.created_at, i.updated_at
`;

export function mapInvoiceItemRow(row) {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    productName: row.product_name,
    unitName: row.unit_name,
    productCategory: row.product_category ?? null,
    quantity: Number(row.quantity),
    unitPricePaise: Number(row.unit_price_paise),
    lineTotalPaise: Number(row.line_total_paise),
  };
}

export function mapInvoiceRow(row, items) {
  const mapped = {
    id: String(row.id),
    billNumber: row.bill_number,
    customerId: String(row.customer_id),
    customerName: row.customer_name,
    customerAccountNumber: row.customer_account_number,
    customerContactPhone: row.customer_contact_phone ?? null,
    orderId: row.order_id === null ? null : String(row.order_id),
    invoiceDate: row.invoice_date,
    status: row.status,
    subtotalPaise: Number(row.subtotal_paise),
    discountType: row.discount_type,
    discountPercent: Number(row.discount_percent),
    discountPaise: Number(row.discount_paise),
    taxRatePercent: Number(row.tax_rate_percent),
    taxPaise: Number(row.tax_paise),
    totalPaise: Number(row.total_paise),
    notes: row.notes,
    createdBy: row.created_by === null ? null : String(row.created_by),
    voidedAt: row.voided_at,
    voidedBy: row.voided_by === null ? null : String(row.voided_by),
    voidReason: row.void_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.paid_paise !== undefined) {
    mapped.paidPaise = Number(row.paid_paise);
    mapped.duePaise = Number(row.total_paise) - Number(row.paid_paise);
  }
  if (items !== undefined) {
    mapped.items = items;
  }
  return mapped;
}

export const invoiceModel = {
  async list({ search, distributorId, customerId, status, fromDate, toDate, limit, offset }, executor = db) {
    const conditions = [];
    const params = [];

    if (distributorId) {
      conditions.push('c.distributor_id = ?');
      params.push(distributorId);
    }
    if (customerId) {
      conditions.push('i.customer_id = ?');
      params.push(customerId);
    }
    if (status) {
      conditions.push('i.status = ?');
      params.push(status);
    }
    if (fromDate) {
      conditions.push('i.invoice_date >= ?');
      params.push(fromDate);
    }
    if (toDate) {
      conditions.push('i.invoice_date <= ?');
      params.push(toDate);
    }
    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      conditions.push(
        '(i.bill_number LIKE ? ESCAPE \'\\\\\' OR c.name LIKE ? ESCAPE \'\\\\\' OR c.account_number LIKE ? ESCAPE \'\\\\\')',
      );
      params.push(pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [[countRow]] = await executor.query(
      `SELECT COUNT(*) AS total
       FROM invoices i
       JOIN customers c ON c.id = i.customer_id
       ${whereClause}`,
      params,
    );
    const [rows] = await executor.query(
      `SELECT ${INVOICE_SELECT},
              COALESCE((
                SELECT SUM(p.amount_paise)
                FROM payments p
                WHERE p.invoice_id = i.id AND p.status = 'posted'
              ), 0) AS paid_paise
       FROM invoices i
       JOIN customers c ON c.id = i.customer_id
       ${whereClause}
       ORDER BY i.invoice_date DESC, i.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    return { rows, total: Number(countRow.total) };
  },

  async findById(id, executor = db) {
    const [rows] = await executor.execute(
      `SELECT ${INVOICE_SELECT},
              COALESCE((
                SELECT SUM(p.amount_paise)
                FROM payments p
                WHERE p.invoice_id = i.id AND p.status = 'posted'
              ), 0) AS paid_paise
       FROM invoices i
       JOIN customers c ON c.id = i.customer_id
       WHERE i.id = ?
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findByIdForUpdate(id, executor) {
    const [rows] = await executor.execute(
      `SELECT ${INVOICE_SELECT}
       FROM invoices i
       JOIN customers c ON c.id = i.customer_id
       WHERE i.id = ?
       LIMIT 1
       FOR UPDATE OF i`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findItems(invoiceId, executor = db) {
    const [rows] = await executor.execute(
      `SELECT ii.id, ii.product_id, ii.product_name, ii.unit_name, p.category AS product_category,
              ii.quantity, ii.unit_price_paise, ii.line_total_paise
       FROM invoice_items ii
       LEFT JOIN products p ON p.id = ii.product_id
       WHERE ii.invoice_id = ?
       ORDER BY ii.id ASC`,
      [invoiceId],
    );
    return rows;
  },

  async countActivePayments(invoiceId, executor) {
    const [[row]] = await executor.execute(
      'SELECT COUNT(*) AS cnt FROM payments WHERE invoice_id = ? AND status = \'posted\'',
      [invoiceId],
    );
    return Number(row.cnt);
  },

  async create(header, items, executor) {
    const [result] = await executor.execute(
      `INSERT INTO invoices
        (bill_number, customer_id, order_id, invoice_date, status,
         subtotal_paise, discount_type, discount_percent, discount_paise,
         tax_rate_percent, tax_paise, total_paise, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        header.billNumber,
        header.customerId,
        header.orderId,
        header.invoiceDate,
        header.status,
        header.subtotalPaise,
        header.discountType,
        header.discountPercent,
        header.discountPaise,
        header.taxRatePercent,
        header.taxPaise,
        header.totalPaise,
        header.notes,
        header.createdBy,
      ],
    );
    const invoiceId = String(result.insertId);

    for (const item of items) {
      await executor.execute(
        `INSERT INTO invoice_items
          (invoice_id, product_id, product_name, unit_name, quantity, unit_price_paise)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          invoiceId,
          item.productId,
          item.productName,
          item.unitName,
          item.quantityFormatted,
          item.unitPricePaise,
        ],
      );
    }

    return invoiceId;
  },

  async markPosted(id, executor) {
    await executor.execute('UPDATE invoices SET status = \'posted\' WHERE id = ?', [id]);
  },

  async markVoid(id, voidedBy, reason, executor) {
    await executor.execute(
      `UPDATE invoices
       SET status = 'void', voided_at = CURRENT_TIMESTAMP(6), voided_by = ?, void_reason = ?
       WHERE id = ?`,
      [voidedBy, reason, id],
    );
  },
};
