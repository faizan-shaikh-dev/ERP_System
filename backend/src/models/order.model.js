import { db } from '../db.js';
import { escapeLike } from '../lib/validation.js';

const ORDER_SELECT = `
  o.id, o.order_number, o.customer_id, c.name AS customer_name, c.account_number AS customer_account_number,
  o.order_date, o.status, o.notes, o.created_by, o.created_at, o.updated_at
`;

export function mapOrderItemRow(row) {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    productName: row.product_name,
    unitName: row.unit_name,
    quantity: Number(row.quantity),
    unitPricePaise: Number(row.unit_price_paise),
    lineTotalPaise: Number(row.line_total_paise),
  };
}

export function mapOrderRow(row, items) {
  const mapped = {
    id: String(row.id),
    orderNumber: row.order_number,
    customerId: String(row.customer_id),
    customerName: row.customer_name,
    customerAccountNumber: row.customer_account_number,
    orderDate: row.order_date,
    status: row.status,
    notes: row.notes,
    createdBy: row.created_by === null ? null : String(row.created_by),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (items !== undefined) {
    mapped.items = items;
  }
  return mapped;
}

export const orderModel = {
  async list({ search, distributorId, customerId, status, fromDate, toDate, limit, offset }, executor = db) {
    const conditions = [];
    const params = [];

    if (distributorId) {
      conditions.push('c.distributor_id = ?');
      params.push(distributorId);
    }
    if (customerId) {
      conditions.push('o.customer_id = ?');
      params.push(customerId);
    }
    if (status) {
      conditions.push('o.status = ?');
      params.push(status);
    }
    if (fromDate) {
      conditions.push('o.order_date >= ?');
      params.push(fromDate);
    }
    if (toDate) {
      conditions.push('o.order_date <= ?');
      params.push(toDate);
    }
    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      conditions.push(
        '(o.order_number LIKE ? ESCAPE \'\\\\\' OR c.name LIKE ? ESCAPE \'\\\\\' OR c.account_number LIKE ? ESCAPE \'\\\\\')',
      );
      params.push(pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [[countRow]] = await executor.query(
      `SELECT COUNT(*) AS total
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       ${whereClause}`,
      params,
    );
    const [rows] = await executor.query(
      `SELECT ${ORDER_SELECT}
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       ${whereClause}
       ORDER BY o.order_date DESC, o.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    return { rows, total: Number(countRow.total) };
  },

  async findById(id, executor = db) {
    const [rows] = await executor.execute(
      `SELECT ${ORDER_SELECT}
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE o.id = ?
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findByIdForUpdate(id, executor) {
    const [rows] = await executor.execute(
      `SELECT ${ORDER_SELECT}
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE o.id = ?
       LIMIT 1
       FOR UPDATE OF o`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findItems(orderId, executor = db) {
    const [rows] = await executor.execute(
      `SELECT oi.id, oi.product_id, p.name AS product_name, p.unit_name,
              oi.quantity, oi.unit_price_paise, oi.line_total_paise
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       WHERE oi.order_id = ?
       ORDER BY oi.id ASC`,
      [orderId],
    );
    return rows;
  },

  async create({ orderNumber, customerId, orderDate, status, notes, createdBy, items }, executor) {
    const [result] = await executor.execute(
      `INSERT INTO orders (order_number, customer_id, order_date, status, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [orderNumber, customerId, orderDate, status, notes, createdBy],
    );
    const orderId = String(result.insertId);

    for (const item of items) {
      await executor.execute(
        `INSERT INTO order_items (order_id, product_id, quantity, unit_price_paise)
         VALUES (?, ?, ?, ?)`,
        [orderId, item.productId, item.quantityFormatted, item.unitPricePaise],
      );
    }

    return orderId;
  },

  async updateStatus(id, status, notes, hasNotes, executor) {
    if (hasNotes) {
      await executor.execute('UPDATE orders SET status = ?, notes = ? WHERE id = ?', [status, notes, id]);
    } else {
      await executor.execute('UPDATE orders SET status = ? WHERE id = ?', [status, id]);
    }
    return this.findById(id, executor);
  },
};
