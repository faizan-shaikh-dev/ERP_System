import { db } from '../db.js';
import { escapeLike } from '../lib/validation.js';

const SELECT_COLUMNS = `
  id, account_number, name, from_area, to_area, van_number, contact_phone,
  is_active, created_at, updated_at
`;

export function mapDistributorRow(row) {
  return {
    id: String(row.id),
    accountNumber: row.account_number,
    name: row.name,
    fromArea: row.from_area,
    toArea: row.to_area,
    vanNumber: row.van_number,
    contactPhone: row.contact_phone,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const distributorModel = {
  async list({ search, isActive, limit, offset }, executor = db) {
    const conditions = [];
    const params = [];

    if (isActive !== undefined) {
      conditions.push('is_active = ?');
      params.push(isActive);
    }

    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      conditions.push(
        '(name LIKE ? ESCAPE \'\\\\\' OR account_number LIKE ? ESCAPE \'\\\\\' OR from_area LIKE ? ESCAPE \'\\\\\' OR to_area LIKE ? ESCAPE \'\\\\\' OR van_number LIKE ? ESCAPE \'\\\\\' OR contact_phone LIKE ? ESCAPE \'\\\\\')',
      );
      params.push(pattern, pattern, pattern, pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [[countRow]] = await executor.query(
      `SELECT COUNT(*) AS total FROM distributors ${whereClause}`,
      params,
    );
    const [rows] = await executor.query(
      `SELECT ${SELECT_COLUMNS}
       FROM distributors
       ${whereClause}
       ORDER BY name ASC, id ASC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    return { rows, total: Number(countRow.total) };
  },

  async findById(id, executor = db) {
    const [rows] = await executor.execute(
      `SELECT ${SELECT_COLUMNS} FROM distributors WHERE id = ? LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findByIdForUpdate(id, executor) {
    const [rows] = await executor.execute(
      `SELECT ${SELECT_COLUMNS} FROM distributors WHERE id = ? LIMIT 1 FOR UPDATE`,
      [id],
    );
    return rows[0] ?? null;
  },

  async create(data, executor) {
    const [result] = await executor.execute(
      `INSERT INTO distributors (account_number, name, from_area, to_area, van_number, contact_phone, is_active)
       VALUES (?, ?, ?, ?, ?, ?, TRUE)`,
      [
        data.accountNumber,
        data.name,
        data.fromArea,
        data.toArea,
        data.vanNumber,
        data.contactPhone,
      ],
    );
    return this.findById(result.insertId, executor);
  },

  async updateFields(id, updates, values, executor) {
    if (updates.length > 0) {
      await executor.execute(
        `UPDATE distributors SET ${updates.join(', ')} WHERE id = ?`,
        [...values, id],
      );
    }
    return this.findById(id, executor);
  },

  async setActive(id, isActive, executor) {
    await executor.execute('UPDATE distributors SET is_active = ? WHERE id = ?', [isActive, id]);
    return this.findById(id, executor);
  },
};
