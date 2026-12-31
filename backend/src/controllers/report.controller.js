import { AppError } from '../lib/errors.js';
import { assertValidIsoDate } from '../lib/money.js';
import {
  buildPaginatedResponse,
  normalizeOptionalText,
  parseOptionalBoolean,
  parsePagination,
} from '../lib/validation.js';
import { customerModel, mapCustomerRow } from '../models/customer.model.js';
import { reportModel } from '../models/report.model.js';

export const reportController = {
  async balances(request) {
    const { page, limit, offset } = parsePagination(request.query);
    const nonZeroOnly = parseOptionalBoolean(request.query.nonZeroOnly) ?? false;

    const { rows, total, summary } = await reportModel.getBalanceList({
      distributorId: request.query.distributorId,
      search: normalizeOptionalText(request.query.search),
      nonZeroOnly,
      limit,
      offset,
    });

    const items = rows.map((row) => ({
      customerId: String(row.customer_id),
      accountNumber: row.account_number,
      customerName: row.customer_name,
      distributorId: row.distributor_id === null ? null : String(row.distributor_id),
      distributorName: row.distributor_name ?? null,
      contactPhone: row.contact_phone,
      isActive: Boolean(row.is_active),
      totalDebitPaise: Number(row.total_debit_paise),
      totalCreditPaise: Number(row.total_credit_paise),
      balancePaise: Number(row.balance_paise),
    }));

    return {
      ...buildPaginatedResponse(items, total, page, limit),
      summary,
    };
  },

  async customerStatement(request) {
    const { customerId, fromDate, toDate } = request.query;
    if (fromDate) assertValidIsoDate(fromDate, 'fromDate');
    if (toDate) assertValidIsoDate(toDate, 'toDate');
    if (fromDate && toDate && fromDate > toDate) {
      throw new AppError(400, 'fromDate cannot be after toDate', 'INVALID_DATE_RANGE');
    }

    const customerRow = await customerModel.findById(customerId);
    if (!customerRow) {
      throw new AppError(404, 'Customer not found', 'NOT_FOUND');
    }

    const openingBalancePaise = await reportModel.getCustomerOpeningBalance(customerId, fromDate);
    const rawEntries = await reportModel.getCustomerStatementEntries({ customerId, fromDate, toDate });

    let runningBalancePaise = openingBalancePaise;
    let periodDebitPaise = 0;
    let periodCreditPaise = 0;

    const entries = rawEntries.map((row) => {
      const debitPaise = Number(row.debit_paise);
      const creditPaise = Number(row.credit_paise);
      periodDebitPaise += debitPaise;
      periodCreditPaise += creditPaise;
      runningBalancePaise += debitPaise - creditPaise;

      return {
        id: String(row.id),
        entryDate: row.entry_date,
        entryType: row.entry_type,
        debitPaise,
        creditPaise,
        runningBalancePaise,
        sourceType: row.source_type,
        sourceId: String(row.source_id),
        memo: row.memo,
        createdAt: row.created_at,
      };
    });

    return {
      customer: mapCustomerRow(customerRow),
      fromDate: fromDate ?? null,
      toDate: toDate ?? null,
      openingBalancePaise,
      periodDebitPaise,
      periodCreditPaise,
      closingBalancePaise: runningBalancePaise,
      entries,
    };
  },

  async paidBills(request) {
    const { page, limit, offset } = parsePagination(request.query);
    if (request.query.fromDate) assertValidIsoDate(request.query.fromDate, 'fromDate');
    if (request.query.toDate) assertValidIsoDate(request.query.toDate, 'toDate');

    const { rows, total, totalBilledPaise } = await reportModel.getPaidBills({
      distributorId: request.query.distributorId,
      customerId: request.query.customerId,
      fromDate: request.query.fromDate,
      toDate: request.query.toDate,
      limit,
      offset,
    });

    const items = rows.map((row) => ({
      invoiceId: String(row.invoice_id),
      billNumber: row.bill_number,
      invoiceDate: row.invoice_date,
      customerId: String(row.customer_id),
      customerAccountNumber: row.customer_account_number,
      customerName: row.customer_name,
      distributorId: row.distributor_id === null ? null : String(row.distributor_id),
      distributorName: row.distributor_name ?? null,
      totalPaise: Number(row.total_paise),
      paidPaise: Number(row.paid_paise),
      lastPaymentDate: row.last_payment_date,
    }));

    return {
      ...buildPaginatedResponse(items, total, page, limit),
      summary: { totalBilledPaise },
    };
  },

  async deliverySheet(request) {
    const { deliveryDate, distributorId } = request.query;
    assertValidIsoDate(deliveryDate, 'deliveryDate');

    const grouped = await reportModel.getDeliverySheet({ deliveryDate, distributorId });
    let totalStops = 0;
    let totalDeliveredThousandths = 0;
    let totalMilkThousandths = 0;
    let totalEmptyCansThousandths = 0;
    let totalCashCollectedPaise = 0;

    const runs = grouped.map(({ run, stops }) => {
      let runDeliveredThousandths = 0;
      let runMilkThousandths = 0;
      let runEmptyCansThousandths = 0;
      let runCashCollectedPaise = 0;

      const mappedStops = stops.map((stop) => {
        const delivered = Number(stop.delivered_quantity);
        const milk = Number(stop.milk_quantity);
        const empties = Number(stop.empty_cans_returned);
        const cash = Number(stop.cash_collected_paise);

        runDeliveredThousandths += Math.round(delivered * 1000);
        runMilkThousandths += Math.round(milk * 1000);
        runEmptyCansThousandths += Math.round(empties * 1000);
        runCashCollectedPaise += cash;

        return {
          id: String(stop.id),
          stopNumber: Number(stop.stop_number),
          customerId: String(stop.customer_id),
          customerAccountNumber: stop.customer_account_number,
          customerNameSnapshot: stop.customer_name_snapshot,
          addressSnapshot: stop.address_snapshot,
          contactSnapshot: stop.contact_snapshot,
          invoiceId: stop.invoice_id === null ? null : String(stop.invoice_id),
          invoiceBillNumber: stop.invoice_bill_number ?? null,
          customerBalancePaise: Number(stop.customer_balance_paise),
          deliveredQuantity: delivered,
          milkQuantity: milk,
          emptyCansReturned: empties,
          cashCollectedPaise: cash,
          status: stop.status,
          notes: stop.notes,
        };
      });

      totalStops += mappedStops.length;
      totalDeliveredThousandths += runDeliveredThousandths;
      totalMilkThousandths += runMilkThousandths;
      totalEmptyCansThousandths += runEmptyCansThousandths;
      totalCashCollectedPaise += runCashCollectedPaise;

      return {
        id: String(run.id),
        runNumber: run.run_number,
        distributorId: String(run.distributor_id),
        distributorName: run.distributor_name,
        deliveryDate: run.delivery_date,
        vanNumberSnapshot: run.van_number_snapshot,
        status: run.status,
        notes: run.notes,
        stops: mappedStops,
        totals: {
          stopCount: mappedStops.length,
          deliveredQuantity: runDeliveredThousandths / 1000,
          milkQuantity: runMilkThousandths / 1000,
          emptyCansReturned: runEmptyCansThousandths / 1000,
          cashCollectedPaise: runCashCollectedPaise,
        },
      };
    });

    return {
      deliveryDate,
      distributorId: distributorId ?? null,
      runs,
      summary: {
        runCount: runs.length,
        totalStops,
        totalDeliveredQuantity: totalDeliveredThousandths / 1000,
        totalMilkQuantity: totalMilkThousandths / 1000,
        totalEmptyCansReturned: totalEmptyCansThousandths / 1000,
        totalCashCollectedPaise,
      },
    };
  },
};
