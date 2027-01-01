import { withTransaction } from '../db.js';
import { recordAuditEvent } from '../lib/audit.js';
import { AppError } from '../lib/errors.js';
import {
  assertValidIsoDate,
  formatQuantityFromThousandths,
  toQuantityThousandths,
} from '../lib/money.js';
import {
  buildPaginatedResponse,
  normalizeOptionalText,
  normalizeRequiredText,
  parsePagination,
} from '../lib/validation.js';
import { customerModel } from '../models/customer.model.js';
import { mapOrderItemRow, mapOrderRow, orderModel } from '../models/order.model.js';
import { productModel } from '../models/product.model.js';

const ALLOWED_TRANSITIONS = Object.freeze({
  booked: new Set(['confirmed', 'dispatched', 'fulfilled', 'cancelled']),
  confirmed: new Set(['dispatched', 'fulfilled', 'cancelled']),
  dispatched: new Set(['fulfilled', 'cancelled']),
  fulfilled: new Set(),
  cancelled: new Set(),
});

async function resolveLineItems(conn, rawItems) {
  const resolved = [];
  for (const raw of rawItems) {
    const product = await productModel.findById(raw.productId, conn);
    if (!product) {
      throw new AppError(400, `Product ${raw.productId} does not exist`, 'INVALID_REFERENCE');
    }
    if (!product.is_active) {
      throw new AppError(400, `Product "${product.name}" is inactive`, 'INACTIVE_REFERENCE');
    }
    const quantityThousandths = toQuantityThousandths(raw.quantity);
    const unitPricePaise = raw.unitPricePaise ?? Number(product.default_price_paise);
    resolved.push({
      productId: String(product.id),
      quantityThousandths,
      quantityFormatted: formatQuantityFromThousandths(quantityThousandths),
      unitPricePaise,
    });
  }
  return resolved;
}

export const orderController = {
  async list(request) {
    const { page, limit, offset } = parsePagination(request.query);
    if (request.query.fromDate) assertValidIsoDate(request.query.fromDate, 'fromDate');
    if (request.query.toDate) assertValidIsoDate(request.query.toDate, 'toDate');

    const { rows, total } = await orderModel.list({
      search: normalizeOptionalText(request.query.search),
      distributorId: request.query.distributorId,
      customerId: request.query.customerId,
      status: request.query.status,
      fromDate: request.query.fromDate,
      toDate: request.query.toDate,
      limit,
      offset,
    });
    return buildPaginatedResponse(rows.map((row) => mapOrderRow(row)), total, page, limit);
  },

  async getById(request) {
    const row = await orderModel.findById(request.params.id);
    if (!row) {
      throw new AppError(404, 'Order not found', 'NOT_FOUND');
    }
    const items = await orderModel.findItems(row.id);
    return { order: mapOrderRow(row, items.map(mapOrderItemRow)) };
  },

  async create(request, reply) {
    const orderNumber = normalizeRequiredText(request.body.orderNumber);
    if (!orderNumber) {
      throw new AppError(400, 'Order number is required', 'VALIDATION_ERROR');
    }
    assertValidIsoDate(request.body.orderDate, 'orderDate');
    const notes = normalizeOptionalText(request.body.notes) ?? null;

    const order = await withTransaction(async (conn) => {
      const customer = await customerModel.findById(request.body.customerId, conn);
      if (!customer) {
        throw new AppError(400, 'Referenced customer does not exist', 'INVALID_REFERENCE');
      }
      if (!customer.is_active) {
        throw new AppError(400, 'Referenced customer is inactive', 'INACTIVE_REFERENCE');
      }

      const items = await resolveLineItems(conn, request.body.items);
      const orderId = await orderModel.create({
        orderNumber,
        customerId: String(customer.id),
        orderDate: request.body.orderDate,
        status: 'booked',
        notes,
        createdBy: request.currentUser.id,
        items,
      }, conn);

      const createdRow = await orderModel.findById(orderId, conn);
      const itemRows = await orderModel.findItems(orderId, conn);
      const mapped = mapOrderRow(createdRow, itemRows.map(mapOrderItemRow));

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'order.created',
        entityType: 'order',
        entityId: mapped.id,
        requestId: request.id,
        afterData: mapped,
      });
      return mapped;
    });

    return reply.code(201).send({ order });
  },

  async updateStatus(request) {
    const { id } = request.params;
    const { status: nextStatus } = request.body;
    const hasNotes = request.body.notes !== undefined;
    const notes = normalizeOptionalText(request.body.notes);

    const order = await withTransaction(async (conn) => {
      const existing = await orderModel.findByIdForUpdate(id, conn);
      if (!existing) {
        throw new AppError(404, 'Order not found', 'NOT_FOUND');
      }

      if (existing.status === nextStatus) {
        const items = await orderModel.findItems(id, conn);
        return mapOrderRow(existing, items.map(mapOrderItemRow));
      }

      const allowed = ALLOWED_TRANSITIONS[existing.status] ?? new Set();
      if (!allowed.has(nextStatus)) {
        throw new AppError(
          409,
          `Cannot change order status from "${existing.status}" to "${nextStatus}"`,
          'INVALID_STATUS_TRANSITION',
        );
      }

      const afterRow = await orderModel.updateStatus(id, nextStatus, notes ?? null, hasNotes, conn);
      const items = await orderModel.findItems(id, conn);
      const mapped = mapOrderRow(afterRow, items.map(mapOrderItemRow));

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'order.status_updated',
        entityType: 'order',
        entityId: mapped.id,
        requestId: request.id,
        beforeData: { status: existing.status },
        afterData: { status: mapped.status },
      });
      return mapped;
    });

    return { order };
  },
};
