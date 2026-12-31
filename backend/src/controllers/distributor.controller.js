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
import { distributorModel, mapDistributorRow } from '../models/distributor.model.js';

export const distributorController = {
  async list(request) {
    const { page, limit, offset } = parsePagination(request.query);
    const { rows, total } = await distributorModel.list({
      search: normalizeOptionalText(request.query.search),
      isActive: parseOptionalBoolean(request.query.isActive),
      limit,
      offset,
    });
    return buildPaginatedResponse(rows.map(mapDistributorRow), total, page, limit);
  },

  async getById(request) {
    const row = await distributorModel.findById(request.params.id);
    if (!row) {
      throw new AppError(404, 'Distributor not found', 'NOT_FOUND');
    }
    return { distributor: mapDistributorRow(row) };
  },

  async create(request, reply) {
    const name = normalizeRequiredText(request.body.name);
    if (!name) {
      throw new AppError(400, 'Distributor name is required', 'VALIDATION_ERROR');
    }

    const data = {
      accountNumber: normalizeOptionalText(request.body.accountNumber) ?? null,
      name,
      fromArea: normalizeOptionalText(request.body.fromArea) ?? null,
      toArea: normalizeOptionalText(request.body.toArea) ?? null,
      vanNumber: normalizeOptionalText(request.body.vanNumber) ?? null,
      contactPhone: normalizeOptionalText(request.body.contactPhone) ?? null,
    };

    const distributor = await withTransaction(async (conn) => {
      const created = await distributorModel.create(data, conn);
      const mapped = mapDistributorRow(created);
      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'distributor.created',
        entityType: 'distributor',
        entityId: mapped.id,
        requestId: request.id,
        afterData: mapped,
      });
      return mapped;
    });

    return reply.code(201).send({ distributor });
  },

  async update(request) {
    const { id } = request.params;
    const body = request.body;

    const distributor = await withTransaction(async (conn) => {
      const existing = await distributorModel.findByIdForUpdate(id, conn);
      if (!existing) {
        throw new AppError(404, 'Distributor not found', 'NOT_FOUND');
      }
      const before = mapDistributorRow(existing);

      const updates = [];
      const values = [];

      if (body.name !== undefined) {
        const name = normalizeRequiredText(body.name);
        if (!name) throw new AppError(400, 'Distributor name cannot be empty', 'VALIDATION_ERROR');
        updates.push('name = ?');
        values.push(name);
      }
      if (body.accountNumber !== undefined) {
        updates.push('account_number = ?');
        values.push(normalizeOptionalText(body.accountNumber));
      }
      if (body.fromArea !== undefined) {
        updates.push('from_area = ?');
        values.push(normalizeOptionalText(body.fromArea));
      }
      if (body.toArea !== undefined) {
        updates.push('to_area = ?');
        values.push(normalizeOptionalText(body.toArea));
      }
      if (body.vanNumber !== undefined) {
        updates.push('van_number = ?');
        values.push(normalizeOptionalText(body.vanNumber));
      }
      if (body.contactPhone !== undefined) {
        updates.push('contact_phone = ?');
        values.push(normalizeOptionalText(body.contactPhone));
      }

      const afterRow = await distributorModel.updateFields(id, updates, values, conn);
      const after = mapDistributorRow(afterRow);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'distributor.updated',
        entityType: 'distributor',
        entityId: after.id,
        requestId: request.id,
        beforeData: before,
        afterData: after,
      });
      return after;
    });

    return { distributor };
  },

  async updateStatus(request) {
    const { id } = request.params;
    const { isActive } = request.body;

    const distributor = await withTransaction(async (conn) => {
      const existing = await distributorModel.findByIdForUpdate(id, conn);
      if (!existing) {
        throw new AppError(404, 'Distributor not found', 'NOT_FOUND');
      }
      const beforeActive = Boolean(existing.is_active);
      const afterRow = await distributorModel.setActive(id, isActive, conn);
      const after = mapDistributorRow(afterRow);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: isActive ? 'distributor.reactivated' : 'distributor.deactivated',
        entityType: 'distributor',
        entityId: after.id,
        requestId: request.id,
        beforeData: { isActive: beforeActive },
        afterData: { isActive: after.isActive },
      });
      return after;
    });

    return { distributor };
  },
};
