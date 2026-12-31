import { withTransaction } from '../db.js';
import { recordAuditEvent } from '../lib/audit.js';
import { AppError } from '../lib/errors.js';
import {
  buildPaginatedResponse,
  normalizeOptionalText,
  normalizeRequiredText,
  parseOptionalBoolean,
  parsePagination,
} from '../lib/validation.js';
import { mapProductRow, productModel } from '../models/product.model.js';

export const productController = {
  async list(request) {
    const { page, limit, offset } = parsePagination(request.query);
    const { rows, total } = await productModel.list({
      search: normalizeOptionalText(request.query.search),
      category: request.query.category,
      isActive: parseOptionalBoolean(request.query.isActive),
      limit,
      offset,
    });
    return buildPaginatedResponse(rows.map(mapProductRow), total, page, limit);
  },

  async getById(request) {
    const row = await productModel.findById(request.params.id);
    if (!row) {
      throw new AppError(404, 'Product not found', 'NOT_FOUND');
    }
    return { product: mapProductRow(row) };
  },

  async create(request, reply) {
    const name = normalizeRequiredText(request.body.name);
    const unitName = normalizeRequiredText(request.body.unitName);
    if (!name) throw new AppError(400, 'Product name is required', 'VALIDATION_ERROR');
    if (!unitName) throw new AppError(400, 'Unit name is required', 'VALIDATION_ERROR');

    const data = {
      sku: normalizeOptionalText(request.body.sku) ?? null,
      name,
      unitName,
      category: request.body.category ?? 'water',
      defaultPricePaise: request.body.defaultPricePaise ?? 0,
    };

    const product = await withTransaction(async (conn) => {
      const created = await productModel.create(data, conn);
      const mapped = mapProductRow(created);
      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'product.created',
        entityType: 'product',
        entityId: mapped.id,
        requestId: request.id,
        afterData: mapped,
      });
      return mapped;
    });

    return reply.code(201).send({ product });
  },

  async update(request) {
    const { id } = request.params;
    const body = request.body;

    const product = await withTransaction(async (conn) => {
      const existing = await productModel.findByIdForUpdate(id, conn);
      if (!existing) {
        throw new AppError(404, 'Product not found', 'NOT_FOUND');
      }
      const before = mapProductRow(existing);

      const updates = [];
      const values = [];

      if (body.sku !== undefined) {
        updates.push('sku = ?');
        values.push(normalizeOptionalText(body.sku));
      }
      if (body.name !== undefined) {
        const name = normalizeRequiredText(body.name);
        if (!name) throw new AppError(400, 'Product name cannot be empty', 'VALIDATION_ERROR');
        updates.push('name = ?');
        values.push(name);
      }
      if (body.unitName !== undefined) {
        const unitName = normalizeRequiredText(body.unitName);
        if (!unitName) throw new AppError(400, 'Unit name cannot be empty', 'VALIDATION_ERROR');
        updates.push('unit_name = ?');
        values.push(unitName);
      }
      if (body.category !== undefined) {
        updates.push('category = ?');
        values.push(body.category);
      }
      if (body.defaultPricePaise !== undefined) {
        updates.push('default_price_paise = ?');
        values.push(body.defaultPricePaise);
      }

      const afterRow = await productModel.updateFields(id, updates, values, conn);
      const after = mapProductRow(afterRow);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'product.updated',
        entityType: 'product',
        entityId: after.id,
        requestId: request.id,
        beforeData: before,
        afterData: after,
      });
      return after;
    });

    return { product };
  },

  async updateStatus(request) {
    const { id } = request.params;
    const { isActive } = request.body;

    const product = await withTransaction(async (conn) => {
      const existing = await productModel.findByIdForUpdate(id, conn);
      if (!existing) {
        throw new AppError(404, 'Product not found', 'NOT_FOUND');
      }
      const beforeActive = Boolean(existing.is_active);
      const afterRow = await productModel.setActive(id, isActive, conn);
      const after = mapProductRow(afterRow);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: isActive ? 'product.reactivated' : 'product.deactivated',
        entityType: 'product',
        entityId: after.id,
        requestId: request.id,
        beforeData: { isActive: beforeActive },
        afterData: { isActive: after.isActive },
      });
      return after;
    });

    return { product };
  },
};
