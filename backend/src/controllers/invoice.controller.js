import { withTransaction } from '../db.js';
import { recordAuditEvent } from '../lib/audit.js';
import { AppError } from '../lib/errors.js';
import {
  assertValidIsoDate,
  computeInvoiceTotals,
  computeLineTotalPaise,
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
import { invoiceModel, mapInvoiceItemRow, mapInvoiceRow } from '../models/invoice.model.js';
import { ledgerModel } from '../models/ledger.model.js';
import { orderModel } from '../models/order.model.js';
import { productModel } from '../models/product.model.js';

async function resolveInvoiceItems(conn, rawItems) {
  const resolved = [];
  let subtotalPaise = 0;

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
    const lineTotalPaise = computeLineTotalPaise(quantityThousandths, unitPricePaise);
    subtotalPaise += lineTotalPaise;

    resolved.push({
      productId: String(product.id),
      productName: product.name,
      unitName: product.unit_name,
      quantityThousandths,
      quantityFormatted: formatQuantityFromThousandths(quantityThousandths),
      unitPricePaise,
      lineTotalPaise,
    });
  }

  return { items: resolved, subtotalPaise };
}

export const invoiceController = {
  async list(request) {
    const { page, limit, offset } = parsePagination(request.query);
    if (request.query.fromDate) assertValidIsoDate(request.query.fromDate, 'fromDate');
    if (request.query.toDate) assertValidIsoDate(request.query.toDate, 'toDate');

    const { rows, total } = await invoiceModel.list({
      search: normalizeOptionalText(request.query.search),
      distributorId: request.query.distributorId,
      customerId: request.query.customerId,
      status: request.query.status,
      fromDate: request.query.fromDate,
      toDate: request.query.toDate,
      limit,
      offset,
    });
    return buildPaginatedResponse(rows.map((row) => mapInvoiceRow(row)), total, page, limit);
  },

  async getById(request) {
    const row = await invoiceModel.findById(request.params.id);
    if (!row) {
      throw new AppError(404, 'Invoice not found', 'NOT_FOUND');
    }
    const items = await invoiceModel.findItems(row.id);
    return { invoice: mapInvoiceRow(row, items.map(mapInvoiceItemRow)) };
  },

  async create(request, reply) {
    const body = request.body;
    const billNumber = normalizeRequiredText(body.billNumber);
    if (!billNumber) {
      throw new AppError(400, 'Bill number is required', 'VALIDATION_ERROR');
    }
    assertValidIsoDate(body.invoiceDate, 'invoiceDate');
    const status = body.status ?? 'posted';
    const orderId = body.orderId ?? null;
    const notes = normalizeOptionalText(body.notes) ?? null;

    const result = await withTransaction(async (conn) => {
      const customer = await customerModel.findById(body.customerId, conn);
      if (!customer) {
        throw new AppError(400, 'Referenced customer does not exist', 'INVALID_REFERENCE');
      }
      if (!customer.is_active) {
        throw new AppError(400, 'Referenced customer is inactive', 'INACTIVE_REFERENCE');
      }

      if (orderId !== null) {
        const order = await orderModel.findByIdForUpdate(orderId, conn);
        if (!order) {
          throw new AppError(400, 'Referenced order does not exist', 'INVALID_REFERENCE');
        }
        if (String(order.customer_id) !== String(customer.id)) {
          throw new AppError(400, 'Invoice customer does not match order customer', 'CUSTOMER_MISMATCH');
        }
        if (order.status === 'cancelled') {
          throw new AppError(409, 'Cannot create an invoice for a cancelled order', 'ORDER_CANCELLED');
        }
      }

      const { items, subtotalPaise } = await resolveInvoiceItems(conn, body.items);
      const totals = computeInvoiceTotals({
        subtotalPaise,
        discountType: body.discountType ?? 'none',
        discountPaise: body.discountPaise ?? 0,
        discountPercent: body.discountPercent ?? 0,
        taxRatePercent: body.taxRatePercent ?? 0,
      });

      const invoiceId = await invoiceModel.create(
        {
          billNumber,
          customerId: String(customer.id),
          orderId,
          invoiceDate: body.invoiceDate,
          status,
          ...totals,
          notes,
          createdBy: request.currentUser.id,
        },
        items,
        conn,
      );

      // Atomic ledger debit posting for posted invoices with positive total
      if (status === 'posted' && totals.totalPaise > 0) {
        await ledgerModel.appendEntry(
          {
            customerId: String(customer.id),
            entryDate: body.invoiceDate,
            entryType: 'invoice',
            debitPaise: totals.totalPaise,
            creditPaise: 0,
            sourceType: 'invoice',
            sourceId: invoiceId,
            memo: `Invoice ${billNumber}`,
            createdBy: request.currentUser.id,
          },
          conn,
        );
      }

      const createdRow = await invoiceModel.findById(invoiceId, conn);
      const itemRows = await invoiceModel.findItems(invoiceId, conn);
      const invoice = mapInvoiceRow(createdRow, itemRows.map(mapInvoiceItemRow));
      const customerBalancePaise = await ledgerModel.getCustomerBalancePaise(customer.id, conn);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: status === 'posted' ? 'invoice.posted' : 'invoice.draft_created',
        entityType: 'invoice',
        entityId: invoice.id,
        requestId: request.id,
        afterData: invoice,
      });

      return { invoice, customerBalancePaise };
    });

    return reply.code(201).send(result);
  },

  async post(request) {
    const { id } = request.params;

    const result = await withTransaction(async (conn) => {
      const existing = await invoiceModel.findByIdForUpdate(id, conn);
      if (!existing) {
        throw new AppError(404, 'Invoice not found', 'NOT_FOUND');
      }
      if (existing.status !== 'draft') {
        throw new AppError(409, `Only draft invoices can be posted (current: "${existing.status}")`, 'INVALID_STATUS');
      }

      await invoiceModel.markPosted(id, conn);
      const totalPaise = Number(existing.total_paise);
      if (totalPaise > 0) {
        await ledgerModel.appendEntry(
          {
            customerId: String(existing.customer_id),
            entryDate: existing.invoice_date,
            entryType: 'invoice',
            debitPaise: totalPaise,
            creditPaise: 0,
            sourceType: 'invoice',
            sourceId: id,
            memo: `Invoice ${existing.bill_number}`,
            createdBy: request.currentUser.id,
          },
          conn,
        );
      }

      const afterRow = await invoiceModel.findById(id, conn);
      const itemRows = await invoiceModel.findItems(id, conn);
      const invoice = mapInvoiceRow(afterRow, itemRows.map(mapInvoiceItemRow));
      const customerBalancePaise = await ledgerModel.getCustomerBalancePaise(existing.customer_id, conn);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'invoice.posted',
        entityType: 'invoice',
        entityId: invoice.id,
        requestId: request.id,
        beforeData: { status: 'draft' },
        afterData: { status: 'posted', totalPaise: invoice.totalPaise },
      });

      return { invoice, customerBalancePaise };
    });

    return result;
  },

  async void(request) {
    const { id } = request.params;
    const reason = normalizeRequiredText(request.body.reason);
    if (!reason) {
      throw new AppError(400, 'Void reason is required', 'VALIDATION_ERROR');
    }

    const result = await withTransaction(async (conn) => {
      const existing = await invoiceModel.findByIdForUpdate(id, conn);
      if (!existing) {
        throw new AppError(404, 'Invoice not found', 'NOT_FOUND');
      }
      if (existing.status === 'void') {
        throw new AppError(409, 'Invoice is already void', 'ALREADY_VOID');
      }

      const activePaymentCount = await invoiceModel.countActivePayments(id, conn);
      if (activePaymentCount > 0) {
        throw new AppError(
          409,
          'Reverse linked posted payments before voiding this invoice',
          'LINKED_PAYMENTS_EXIST',
        );
      }

      await invoiceModel.markVoid(id, request.currentUser.id, reason, conn);

      const totalPaise = Number(existing.total_paise);
      if (existing.status === 'posted' && totalPaise > 0) {
        await ledgerModel.appendEntry(
          {
            customerId: String(existing.customer_id),
            entryDate: existing.invoice_date,
            entryType: 'reversal',
            debitPaise: 0,
            creditPaise: totalPaise,
            sourceType: 'invoice',
            sourceId: id,
            memo: `Void invoice ${existing.bill_number}: ${reason}`.slice(0, 500),
            createdBy: request.currentUser.id,
          },
          conn,
        );
      }

      const afterRow = await invoiceModel.findById(id, conn);
      const itemRows = await invoiceModel.findItems(id, conn);
      const invoice = mapInvoiceRow(afterRow, itemRows.map(mapInvoiceItemRow));
      const customerBalancePaise = await ledgerModel.getCustomerBalancePaise(existing.customer_id, conn);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'invoice.voided',
        entityType: 'invoice',
        entityId: invoice.id,
        requestId: request.id,
        beforeData: { status: existing.status, totalPaise },
        afterData: { status: 'void', reason },
      });

      return { invoice, customerBalancePaise };
    });

    return result;
  },
};
