import { db } from '../db.js';
import { escapeLike } from '../lib/validation.js';

const SELECT_COLUMNS = `
  id, sku, name, unit_name, category, default_price_paise, is_active, created_at, updated_at
`;

export function mapProductRow(row) {
  return {
    id: String(row.id),
    sku: row.sku,
    name: row.name,
    unitName: row.unit_name,
    category: row.category,
    defaultPricePaise: Number(row.default_price_paise),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const productModel = {
  async list({ search, category, isActive, limit, offset }, executor = db) {
    const conditions = [];
    const params = [];

    if (category) {
      conditions.push('category = ?');
      params.push(category);
    }

    if (isActive !== undefined) {
      conditions.push('is_active = ?');
      params.push(isActive);
    }

    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      conditions.push(
        '(name LIKE ? ESCAPE \'\\\\\' OR sku LIKE ? ESCAPE \'\\\\\' OR unit_name LIKE ? ESCAPE \'\\\\\')',
      );
      params.push(pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [[countRow]] = await executor.query(
      `SELECT COUNT(*) AS total FROM products ${whereClause}`,
      params,
    );
    const [rows] = await executor.query(
      `SELECT ${SELECT_COLUMNS}
       FROM products
       ${whereClause}
       ORDER BY name ASC, id ASC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    return { rows, total: Number(countRow.total) };
  },

  async findById(id, executor = db) {
    const [rows] = await executor.execute(
      `SELECT ${SELECT_COLUMNS} FROM products WHERE id = ? LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findByIdForUpdate(id, executor) {
    const [rows] = await executor.execute(
      `SELECT ${SELECT_COLUMNS} FROM products WHERE id = ? LIMIT 1 FOR UPDATE`,
      [id],
    );
    return rows[0] ?? null;
  },

  async create(data, executor) {
    const [result] = await executor.execute(
      `INSERT INTO products (sku, name, unit_name, category, default_price_paise, is_active)
       VALUES (?, ?, ?, ?, ?, TRUE)`,
      [data.sku, data.name, data.unitName, data.category, data.defaultPricePaise],
    );
    return this.findById(result.insertId, executor);
  },

  async updateFields(id, updates, values, executor) {
    if (updates.length > 0) {
      await executor.execute(
        `UPDATE products SET ${updates.join(', ')} WHERE id = ?`,
        [...values, id],
      );
    }
    return this.findById(id, executor);
  },

  async setActive(id, isActive, executor) {
    await executor.execute('UPDATE products SET is_active = ? WHERE id = ?', [isActive, id]);
    return this.findById(id, executor);
  },
};
