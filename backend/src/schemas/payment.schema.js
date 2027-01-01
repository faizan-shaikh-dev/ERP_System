import { DATE_PATTERN } from '../lib/money.js';
import { idParamSchema } from '../lib/validation.js';

const positiveIdString = { type: 'string', pattern: '^[1-9][0-9]*$' };
const paymentMethods = ['cash', 'upi', 'bank_transfer', 'cheque', 'other'];
const paymentStatuses = ['posted', 'reversed'];

export const listPaymentsSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      search: { type: 'string', maxLength: 200 },
      distributorId: positiveIdString,
      customerId: positiveIdString,
      invoiceId: positiveIdString,
      status: { type: 'string', enum: paymentStatuses },
      method: { type: 'string', enum: paymentMethods },
      fromDate: { type: 'string', pattern: DATE_PATTERN },
      toDate: { type: 'string', pattern: DATE_PATTERN },
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
  },
};

export const getPaymentSchema = {
  params: idParamSchema,
};

export const createPaymentSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['receiptNumber', 'customerId', 'paymentDate', 'amountPaise'],
    properties: {
      receiptNumber: { type: 'string', minLength: 1, maxLength: 64 },
      customerId: positiveIdString,
      invoiceId: { type: ['string', 'null'], pattern: '^[1-9][0-9]*$' },
      paymentDate: { type: 'string', pattern: DATE_PATTERN },
      amountPaise: { type: 'integer', minimum: 1 },
      method: { type: 'string', enum: paymentMethods },
      reference: { type: ['string', 'null'], maxLength: 200 },
      notes: { type: ['string', 'null'], maxLength: 2000 },
    },
  },
};

export const reversePaymentSchema = {
  params: idParamSchema,
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['reason'],
    properties: {
      reason: { type: 'string', minLength: 1, maxLength: 500 },
    },
  },
};
