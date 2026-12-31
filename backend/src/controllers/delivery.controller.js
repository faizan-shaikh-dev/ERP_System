import { withTransaction } from '../db.js';
import { recordAuditEvent } from '../lib/audit.js';
import { AppError } from '../lib/errors.js';
import {
  assertValidIsoDate,
  formatQuantityFromThousandths,
  toNonNegativeQuantityThousandths,
} from '../lib/money.js';
import {
  buildPaginatedResponse,
  normalizeOptionalText,
  normalizeRequiredText,
  parsePagination,
} from '../lib/validation.js';
import { customerModel } from '../models/customer.model.js';
import { deliveryModel, mapDeliveryRunRow, mapDeliveryStopRow } from '../models/delivery.model.js';
import { distributorModel } from '../models/distributor.model.js';
import { invoiceModel } from '../models/invoice.model.js';

const ALLOWED_RUN_TRANSITIONS = Object.freeze({
  planned: new Set(['in_progress', 'completed', 'cancelled']),
  in_progress: new Set(['completed', 'cancelled']),
  completed: new Set(),
  cancelled: new Set(),
});

async function resolveStops(conn, distributorId, rawStops = []) {
  const seenStopNumbers = new Set();
  const resolved = [];

  for (const raw of rawStops) {
    if (seenStopNumbers.has(raw.stopNumber)) {
      throw new AppError(400, `Duplicate stop number ${raw.stopNumber} in delivery run`, 'DUPLICATE_STOP_NUMBER');
    }
    seenStopNumbers.add(raw.stopNumber);

    const customer = await customerModel.findById(raw.customerId, conn);
    if (!customer) {
      throw new AppError(400, `Customer ${raw.customerId} does not exist`, 'INVALID_REFERENCE');
    }
    if (!customer.is_active) {
      throw new AppError(400, `Customer "${customer.name}" is inactive`, 'INACTIVE_REFERENCE');
    }
    if (customer.distributor_id !== null && String(customer.distributor_id) !== String(distributorId)) {
      throw new AppError(
        400,
        `Customer "${customer.name}" belongs to a different distributor`,
        'DISTRIBUTOR_MISMATCH',
      );
    }

    const invoiceId = raw.invoiceId ?? null;
    if (invoiceId !== null) {
      const invoice = await invoiceModel.findById(invoiceId, conn);
      if (!invoice) {
        throw new AppError(400, `Invoice ${invoiceId} does not exist`, 'INVALID_REFERENCE');
      }
      if (String(invoice.customer_id) !== String(customer.id)) {
        throw new AppError(400, 'Delivery stop invoice does not belong to the stop customer', 'CUSTOMER_MISMATCH');
      }
      if (invoice.status !== 'posted') {
        throw new AppError(409, 'Delivery stop can only reference a posted invoice', 'INVOICE_NOT_POSTED');
      }
    }

    const deliveredThousandths = toNonNegativeQuantityThousandths(raw.deliveredQuantity ?? 0, 'Delivered water quantity');
    const milkThousandths = toNonNegativeQuantityThousandths(raw.milkQuantity ?? 0, 'Delivered milk quantity');
    const emptyCansThousandths = toNonNegativeQuantityThousandths(raw.emptyCansReturned ?? 0, 'Empty cans returned');

    resolved.push({
      customerId: String(customer.id),
      invoiceId,
      stopNumber: raw.stopNumber,
      customerNameSnapshot: customer.name,
      addressSnapshot: customer.address,
      contactSnapshot: customer.contact_phone,
      deliveredQuantityFormatted: formatQuantityFromThousandths(deliveredThousandths),
      milkQuantityFormatted: formatQuantityFromThousandths(milkThousandths),
      emptyCansReturnedFormatted: formatQuantityFromThousandths(emptyCansThousandths),
      cashCollectedPaise: raw.cashCollectedPaise ?? 0,
      status: raw.status ?? 'pending',
      notes: normalizeOptionalText(raw.notes) ?? null,
    });
  }

  return resolved;
}

export const deliveryController = {
  async list(request) {
    const { page, limit, offset } = parsePagination(request.query);
    if (request.query.fromDate) assertValidIsoDate(request.query.fromDate, 'fromDate');
    if (request.query.toDate) assertValidIsoDate(request.query.toDate, 'toDate');

    const { rows, total } = await deliveryModel.listRuns({
      search: normalizeOptionalText(request.query.search),
      distributorId: request.query.distributorId,
      status: request.query.status,
      fromDate: request.query.fromDate,
      toDate: request.query.toDate,
      limit,
      offset,
    });
    return buildPaginatedResponse(rows.map((row) => mapDeliveryRunRow(row)), total, page, limit);
  },

  async getById(request) {
    const row = await deliveryModel.findRunById(request.params.id);
    if (!row) {
      throw new AppError(404, 'Delivery run not found', 'NOT_FOUND');
    }
    const stopRows = await deliveryModel.findStopsByRunId(row.id);
    return { deliveryRun: mapDeliveryRunRow(row, stopRows.map(mapDeliveryStopRow)) };
  },

  async create(request, reply) {
    const body = request.body;
    const runNumber = normalizeRequiredText(body.runNumber);
    if (!runNumber) {
      throw new AppError(400, 'Run number is required', 'VALIDATION_ERROR');
    }
    assertValidIsoDate(body.deliveryDate, 'deliveryDate');
    const notes = normalizeOptionalText(body.notes) ?? null;

    const deliveryRun = await withTransaction(async (conn) => {
      const distributor = await distributorModel.findById(body.distributorId, conn);
      if (!distributor) {
        throw new AppError(400, 'Referenced distributor does not exist', 'INVALID_REFERENCE');
      }
      if (!distributor.is_active) {
        throw new AppError(400, 'Referenced distributor is inactive', 'INACTIVE_REFERENCE');
      }

      const stops = await resolveStops(conn, distributor.id, body.stops ?? []);
      const runId = await deliveryModel.createRun(
        {
          runNumber,
          distributorId: String(distributor.id),
          deliveryDate: body.deliveryDate,
          vanNumberSnapshot: distributor.van_number,
          notes,
          createdBy: request.currentUser.id,
        },
        stops,
        conn,
      );

      const createdRow = await deliveryModel.findRunById(runId, conn);
      const stopRows = await deliveryModel.findStopsByRunId(runId, conn);
      const mapped = mapDeliveryRunRow(createdRow, stopRows.map(mapDeliveryStopRow));

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'delivery_run.created',
        entityType: 'delivery_run',
        entityId: mapped.id,
        requestId: request.id,
        afterData: mapped,
      });
      return mapped;
    });

    return reply.code(201).send({ deliveryRun });
  },

  async updateStatus(request) {
    const { id } = request.params;
    const { status: nextStatus } = request.body;
    const hasNotes = request.body.notes !== undefined;
    const notes = normalizeOptionalText(request.body.notes);

    const deliveryRun = await withTransaction(async (conn) => {
      const existing = await deliveryModel.findRunByIdForUpdate(id, conn);
      if (!existing) {
        throw new AppError(404, 'Delivery run not found', 'NOT_FOUND');
      }

      if (existing.status === nextStatus) {
        const stopRows = await deliveryModel.findStopsByRunId(id, conn);
        return mapDeliveryRunRow(existing, stopRows.map(mapDeliveryStopRow));
      }

      const allowed = ALLOWED_RUN_TRANSITIONS[existing.status] ?? new Set();
      if (!allowed.has(nextStatus)) {
        throw new AppError(
          409,
          `Cannot change delivery run status from "${existing.status}" to "${nextStatus}"`,
          'INVALID_STATUS_TRANSITION',
        );
      }

      const afterRow = await deliveryModel.updateRunStatus(id, nextStatus, notes ?? null, hasNotes, conn);
      const stopRows = await deliveryModel.findStopsByRunId(id, conn);
      const mapped = mapDeliveryRunRow(afterRow, stopRows.map(mapDeliveryStopRow));

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'delivery_run.status_updated',
        entityType: 'delivery_run',
        entityId: mapped.id,
        requestId: request.id,
        beforeData: { status: existing.status },
        afterData: { status: mapped.status },
      });
      return mapped;
    });

    return { deliveryRun };
  },

  async updateStop(request) {
    const { id, stopId } = request.params;
    const body = request.body;

    const stop = await withTransaction(async (conn) => {
      const run = await deliveryModel.findRunByIdForUpdate(id, conn);
      if (!run) {
        throw new AppError(404, 'Delivery run not found', 'NOT_FOUND');
      }
      if (run.status === 'cancelled') {
        throw new AppError(409, 'Cannot update stops on a cancelled delivery run', 'RUN_CANCELLED');
      }

      const existing = await deliveryModel.findStopByIdForUpdate(id, stopId, conn);
      if (!existing) {
        throw new AppError(404, 'Delivery stop not found', 'NOT_FOUND');
      }
      const before = mapDeliveryStopRow(existing);

      const updates = [];
      const values = [];

      if (body.deliveredQuantity !== undefined) {
        const q = toNonNegativeQuantityThousandths(body.deliveredQuantity, 'Delivered water quantity');
        updates.push('delivered_quantity = ?');
        values.push(formatQuantityFromThousandths(q));
      }
      if (body.milkQuantity !== undefined) {
        const q = toNonNegativeQuantityThousandths(body.milkQuantity, 'Delivered milk quantity');
        updates.push('milk_quantity = ?');
        values.push(formatQuantityFromThousandths(q));
      }
      if (body.emptyCansReturned !== undefined) {
        const q = toNonNegativeQuantityThousandths(body.emptyCansReturned, 'Empty cans returned');
        updates.push('empty_cans_returned = ?');
        values.push(formatQuantityFromThousandths(q));
      }
      if (body.cashCollectedPaise !== undefined) {
        updates.push('cash_collected_paise = ?');
        values.push(body.cashCollectedPaise);
      }
      if (body.status !== undefined) {
        updates.push('status = ?');
        values.push(body.status);
      }
      if (body.notes !== undefined) {
        updates.push('notes = ?');
        values.push(normalizeOptionalText(body.notes));
      }

      const afterRow = await deliveryModel.updateStopFields(id, stopId, updates, values, conn);
      const after = mapDeliveryStopRow(afterRow);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'delivery_stop.updated',
        entityType: 'delivery_stop',
        entityId: after.id,
        requestId: request.id,
        beforeData: before,
        afterData: after,
      });
      return after;
    });

    return { stop };
  },
};
