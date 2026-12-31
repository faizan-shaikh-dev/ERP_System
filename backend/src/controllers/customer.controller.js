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
import { customerModel, mapCustomerRow } from '../models/customer.model.js';
import { distributorModel } from '../models/distributor.model.js';

async function ensureActiveDistributor(conn, distributorId) {
  const row = await distributorModel.findById(distributorId, conn);
  if (!row) {
    throw new AppError(400, 'Referenced distributor does not exist', 'INVALID_REFERENCE');
  }
  if (!row.is_active) {
    throw new AppError(400, 'Referenced distributor is inactive', 'INACTIVE_REFERENCE');
  }
}

export const customerController = {
  async list(request) {
    const { page, limit, offset } = parsePagination(request.query);
    const { rows, total } = await customerModel.list({
      search: normalizeOptionalText(request.query.search),
      distributorId: request.query.distributorId,
      isActive: parseOptionalBoolean(request.query.isActive),
      limit,
      offset,
    });
    return buildPaginatedResponse(rows.map(mapCustomerRow), total, page, limit);
  },

  async getById(request) {
    const row = await customerModel.findByIdWithBalance(request.params.id);
    if (!row) {
      throw new AppError(404, 'Customer not found', 'NOT_FOUND');
    }
    return { customer: mapCustomerRow(row) };
  },

  async create(request, reply) {
    const accountNumber = normalizeRequiredText(request.body.accountNumber);
    const name = normalizeRequiredText(request.body.name);
    if (!accountNumber) {
      throw new AppError(400, 'Customer account number is required', 'VALIDATION_ERROR');
    }
    if (!name) {
      throw new AppError(400, 'Customer name is required', 'VALIDATION_ERROR');
    }

    const data = {
      distributorId: request.body.distributorId ?? null,
      accountNumber,
      legacyId: normalizeOptionalText(request.body.legacyId) ?? null,
      name,
      address: normalizeOptionalText(request.body.address) ?? null,
      area: normalizeOptionalText(request.body.area) ?? null,
      contactPhone: normalizeOptionalText(request.body.contactPhone) ?? null,
    };

    const customer = await withTransaction(async (conn) => {
      if (data.distributorId !== null) {
        await ensureActiveDistributor(conn, data.distributorId);
      }
      const created = await customerModel.create(data, conn);
      const mapped = mapCustomerRow(created);
      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'customer.created',
        entityType: 'customer',
        entityId: mapped.id,
        requestId: request.id,
        afterData: mapped,
      });
      return mapped;
    });

    return reply.code(201).send({ customer });
  },

  async update(request) {
    const { id } = request.params;
    const body = request.body;

    const customer = await withTransaction(async (conn) => {
      const existing = await customerModel.findByIdForUpdate(id, conn);
      if (!existing) {
        throw new AppError(404, 'Customer not found', 'NOT_FOUND');
      }
      const before = mapCustomerRow(existing);

      const updates = [];
      const values = [];

      // Confirmed business rule (A2): distributor is fixed per customer once assigned.
      if (body.distributorId !== undefined) {
        const incomingDistributorId = body.distributorId;
        if (before.distributorId !== null && incomingDistributorId !== before.distributorId) {
          throw new AppError(
            409,
            'Customer distributor is fixed and cannot be transferred',
            'DISTRIBUTOR_FIXED',
          );
        }
        if (before.distributorId === null && incomingDistributorId !== null) {
          await ensureActiveDistributor(conn, incomingDistributorId);
          updates.push('distributor_id = ?');
          values.push(incomingDistributorId);
        }
      }

      if (body.accountNumber !== undefined) {
        const accountNumber = normalizeRequiredText(body.accountNumber);
        if (!accountNumber) {
          throw new AppError(400, 'Customer account number cannot be empty', 'VALIDATION_ERROR');
        }
        updates.push('account_number = ?');
        values.push(accountNumber);
      }
      if (body.legacyId !== undefined) {
        updates.push('legacy_id = ?');
        values.push(normalizeOptionalText(body.legacyId));
      }
      if (body.name !== undefined) {
        const name = normalizeRequiredText(body.name);
        if (!name) throw new AppError(400, 'Customer name cannot be empty', 'VALIDATION_ERROR');
        updates.push('name = ?');
        values.push(name);
      }
      if (body.address !== undefined) {
        updates.push('address = ?');
        values.push(normalizeOptionalText(body.address));
      }
      if (body.area !== undefined) {
        updates.push('area = ?');
        values.push(normalizeOptionalText(body.area));
      }
      if (body.contactPhone !== undefined) {
        updates.push('contact_phone = ?');
        values.push(normalizeOptionalText(body.contactPhone));
      }

      const afterRow = await customerModel.updateFields(id, updates, values, conn);
      const after = mapCustomerRow(afterRow);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'customer.updated',
        entityType: 'customer',
        entityId: after.id,
        requestId: request.id,
        beforeData: before,
        afterData: after,
      });
      return after;
    });

    return { customer };
  },

  async updateStatus(request) {
    const { id } = request.params;
    const { isActive } = request.body;

    const customer = await withTransaction(async (conn) => {
      const existing = await customerModel.findByIdForUpdate(id, conn);
      if (!existing) {
        throw new AppError(404, 'Customer not found', 'NOT_FOUND');
      }
      const beforeActive = Boolean(existing.is_active);
      const afterRow = await customerModel.setActive(id, isActive, conn);
      const after = mapCustomerRow(afterRow);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: isActive ? 'customer.reactivated' : 'customer.deactivated',
        entityType: 'customer',
        entityId: after.id,
        requestId: request.id,
        beforeData: { isActive: beforeActive },
        afterData: { isActive: after.isActive },
      });
      return after;
    });

    return { customer };
  },
};
