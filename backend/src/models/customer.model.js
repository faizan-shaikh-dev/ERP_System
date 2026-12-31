import { db } from '../db.js';
import { escapeLike } from '../lib/validation.js';

const SELECT_COLUMNS = `
  c.id, c.distributor_id, d.name AS distributor_name, c.account_number, c.legacy_id,
  c.name, c.address, c.area, c.contact_phone, c.is_active, c.created_at, c.updated_at
`;

export function mapCustomerRow(row) {
  const mapped = {
    id: String(row.id),
    distributorId: row.distributor_id === null ? null : String(row.distributor_id),
    distributorName: row.distributor_name ?? null,
    accountNumber: row.account_number,
    legacyId: row.legacy_id,
    name: row.name,
    address: row.address,
    area: row.area,
    contactPhone: row.contact_phone,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.balance_paise !== undefined) {
    mapped.balancePaise = Number(row.balance_paise);
  }
  return mapped;
}

export const customerModel = {
  async list({ search, distributorId, isActive, limit, offset }, executor = db) {
    const conditions = [];
    const params = [];

    if (isActive !== undefined) {
      conditions.push('c.is_active = ?');
      params.push(isActive);
    }

    if (distributorId) {
      conditions.push('c.distributor_id = ?');
      params.push(distributorId);
    }

    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      conditions.push(
        '(c.name LIKE ? ESCAPE \'\\\\\' OR c.account_number LIKE ? ESCAPE \'\\\\\' OR c.legacy_id LIKE ? ESCAPE \'\\\\\' OR c.area LIKE ? ESCAPE \'\\\\\' OR c.contact_phone LIKE ? ESCAPE \'\\\\\')',
      );
      params.push(pattern, pattern, pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [[countRow]] = await executor.query(
      `SELECT COUNT(*) AS total FROM customers c ${whereClause}`,
      params,
    );
    const [rows] = await executor.query(
      `SELECT ${SELECT_COLUMNS}
       FROM customers c
       LEFT JOIN distributors d ON d.id = c.distributor_id
       ${whereClause}
       ORDER BY c.name ASC, c.id ASC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    return { rows, total: Number(countRow.total) };
  },

  async findById(id, executor = db) {
    const [rows] = await executor.execute(
      `SELECT ${SELECT_COLUMNS}
       FROM customers c
       LEFT JOIN distributors d ON d.id = c.distributor_id
       WHERE c.id = ?
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findByIdWithBalance(id, executor = db) {
    const [rows] = await executor.execute(
      `SELECT ${SELECT_COLUMNS},
              (
                SELECT CAST(COALESCE(SUM(l.debit_paise), 0) AS SIGNED) - CAST(COALESCE(SUM(l.credit_paise), 0) AS SIGNED)
                FROM account_ledger l
                WHERE l.customer_id = c.id
              ) AS balance_paise
       FROM customers c
       LEFT JOIN distributors d ON d.id = c.distributor_id
       WHERE c.id = ?
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findByIdForUpdate(id, executor) {
    const [rows] = await executor.execute(
      `SELECT ${SELECT_COLUMNS}
       FROM customers c
       LEFT JOIN distributors d ON d.id = c.distributor_id
       WHERE c.id = ?
       LIMIT 1
       FOR UPDATE OF c`,
      [id],
    );
    return rows[0] ?? null;
  },

  async create(data, executor) {
    const [result] = await executor.execute(
      `INSERT INTO customers (distributor_id, account_number, legacy_id, name, address, area, contact_phone, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        data.distributorId,
        data.accountNumber,
        data.legacyId,
        data.name,
        data.address,
        data.area,
        data.contactPhone,
      ],
    );
    return this.findById(result.insertId, executor);
  },

  async updateFields(id, updates, values, executor) {
    if (updates.length > 0) {
      await executor.execute(
        `UPDATE customers SET ${updates.join(', ')} WHERE id = ?`,
        [...values, id],
      );
    }
    return this.findById(id, executor);
  },

  async setActive(id, isActive, executor) {
    await executor.execute('UPDATE customers SET is_active = ? WHERE id = ?', [isActive, id]);
    return this.findById(id, executor);
  },
};
