import { withTransaction } from '../db.js';
import { recordAuditEvent } from '../lib/audit.js';
import { AppError } from '../lib/errors.js';
import { assertValidIsoDate } from '../lib/money.js';
import {
  buildPaginatedResponse,
  normalizeOptionalText,
  normalizeRequiredText,
  parsePagination,
} from '../lib/validation.js';
import { customerModel } from '../models/customer.model.js';
import { invoiceModel } from '../models/invoice.model.js';
import { ledgerModel } from '../models/ledger.model.js';
import { mapPaymentRow, paymentModel } from '../models/payment.model.js';

export const paymentController = {
  async list(request) {
    const { page, limit, offset } = parsePagination(request.query);
    if (request.query.fromDate) assertValidIsoDate(request.query.fromDate, 'fromDate');
    if (request.query.toDate) assertValidIsoDate(request.query.toDate, 'toDate');

    const { rows, total } = await paymentModel.list({
      search: normalizeOptionalText(request.query.search),
      distributorId: request.query.distributorId,
      customerId: request.query.customerId,
      invoiceId: request.query.invoiceId,
      status: request.query.status,
      method: request.query.method,
      fromDate: request.query.fromDate,
      toDate: request.query.toDate,
      limit,
      offset,
    });
    return buildPaginatedResponse(rows.map(mapPaymentRow), total, page, limit);
  },

  async getById(request) {
    const row = await paymentModel.findById(request.params.id);
    if (!row) {
      throw new AppError(404, 'Payment not found', 'NOT_FOUND');
    }
    return { payment: mapPaymentRow(row) };
  },

  async create(request, reply) {
    const body = request.body;
    const receiptNumber = normalizeRequiredText(body.receiptNumber);
    if (!receiptNumber) {
      throw new AppError(400, 'Receipt number is required', 'VALIDATION_ERROR');
    }
    assertValidIsoDate(body.paymentDate, 'paymentDate');

    const invoiceId = body.invoiceId ?? null;
    const method = body.method ?? 'cash';
    const reference = normalizeOptionalText(body.reference) ?? null;
    const notes = normalizeOptionalText(body.notes) ?? null;

    const result = await withTransaction(async (conn) => {
      const customer = await customerModel.findById(body.customerId, conn);
      if (!customer) {
        throw new AppError(400, 'Referenced customer does not exist', 'INVALID_REFERENCE');
      }
      if (!customer.is_active) {
        throw new AppError(400, 'Referenced customer is inactive', 'INACTIVE_REFERENCE');
      }

      let linkedInvoice = null;
      if (invoiceId !== null) {
        linkedInvoice = await invoiceModel.findByIdForUpdate(invoiceId, conn);
        if (!linkedInvoice) {
          throw new AppError(400, 'Referenced invoice does not exist', 'INVALID_REFERENCE');
        }
        if (String(linkedInvoice.customer_id) !== String(customer.id)) {
          throw new AppError(400, 'Payment customer does not match invoice customer', 'CUSTOMER_MISMATCH');
        }
        if (linkedInvoice.status !== 'posted') {
          throw new AppError(409, 'Payments can only be linked to posted invoices', 'INVOICE_NOT_POSTED');
        }
      }

      const paymentId = await paymentModel.create(
        {
          receiptNumber,
          customerId: String(customer.id),
          invoiceId,
          paymentDate: body.paymentDate,
          amountPaise: body.amountPaise,
          method,
          reference,
          notes,
          createdBy: request.currentUser.id,
        },
        conn,
      );

      // Atomic ledger credit posting (supports both invoice-linked and advance/unallocated payments)
      const memo = linkedInvoice
        ? `Payment ${receiptNumber} (Bill ${linkedInvoice.bill_number})`
        : `Advance payment ${receiptNumber}`;

      await ledgerModel.appendEntry(
        {
          customerId: String(customer.id),
          entryDate: body.paymentDate,
          entryType: 'payment',
          debitPaise: 0,
          creditPaise: body.amountPaise,
          sourceType: 'payment',
          sourceId: paymentId,
          memo: memo.slice(0, 500),
          createdBy: request.currentUser.id,
        },
        conn,
      );

      const createdRow = await paymentModel.findById(paymentId, conn);
      const payment = mapPaymentRow(createdRow);
      const customerBalancePaise = await ledgerModel.getCustomerBalancePaise(customer.id, conn);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'payment.recorded',
        entityType: 'payment',
        entityId: payment.id,
        requestId: request.id,
        afterData: payment,
      });

      return { payment, customerBalancePaise };
    });

    return reply.code(201).send(result);
  },

  async reverse(request) {
    const { id } = request.params;
    const reason = normalizeRequiredText(request.body.reason);
    if (!reason) {
      throw new AppError(400, 'Reversal reason is required', 'VALIDATION_ERROR');
    }

    const result = await withTransaction(async (conn) => {
      const existing = await paymentModel.findByIdForUpdate(id, conn);
      if (!existing) {
        throw new AppError(404, 'Payment not found', 'NOT_FOUND');
      }
      if (existing.status === 'reversed') {
        throw new AppError(409, 'Payment is already reversed', 'ALREADY_REVERSED');
      }

      await paymentModel.markReversed(id, request.currentUser.id, reason, conn);

      await ledgerModel.appendEntry(
        {
          customerId: String(existing.customer_id),
          entryDate: existing.payment_date,
          entryType: 'reversal',
          debitPaise: Number(existing.amount_paise),
          creditPaise: 0,
          sourceType: 'payment',
          sourceId: id,
          memo: `Reverse payment ${existing.receipt_number}: ${reason}`.slice(0, 500),
          createdBy: request.currentUser.id,
        },
        conn,
      );

      const afterRow = await paymentModel.findById(id, conn);
      const payment = mapPaymentRow(afterRow);
      const customerBalancePaise = await ledgerModel.getCustomerBalancePaise(existing.customer_id, conn);

      await recordAuditEvent(conn, {
        actorUserId: request.currentUser.id,
        action: 'payment.reversed',
        entityType: 'payment',
        entityId: payment.id,
        requestId: request.id,
        beforeData: { status: 'posted', amountPaise: payment.amountPaise },
        afterData: { status: 'reversed', reason },
      });

      return { payment, customerBalancePaise };
    });

    return result;
  },
};
