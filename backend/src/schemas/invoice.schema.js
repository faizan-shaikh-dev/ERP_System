import { DATE_PATTERN } from '../lib/money.js';
import { idParamSchema } from '../lib/validation.js';

const positiveIdString = { type: 'string', pattern: '^[1-9][0-9]*$' };
const invoiceStatuses = ['draft', 'posted', 'void'];

export const listInvoicesSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      search: { type: 'string', maxLength: 200 },
      distributorId: positiveIdString,
      customerId: positiveIdString,
      status: { type: 'string', enum: invoiceStatuses },
      fromDate: { type: 'string', pattern: DATE_PATTERN },
      toDate: { type: 'string', pattern: DATE_PATTERN },
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
  },
};

export const getInvoiceSchema = {
  params: idParamSchema,
};

export const createInvoiceSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['billNumber', 'customerId', 'invoiceDate', 'items'],
    properties: {
      billNumber: { type: 'string', minLength: 1, maxLength: 64 },
      customerId: positiveIdString,
      orderId: { type: ['string', 'null'], pattern: '^[1-9][0-9]*$' },
      invoiceDate: { type: 'string', pattern: DATE_PATTERN },
      status: { type: 'string', enum: ['draft', 'posted'] },
      discountType: { type: 'string', enum: ['none', 'fixed', 'percent'] },
      discountPaise: { type: 'integer', minimum: 0 },
      discountPercent: { type: 'number', minimum: 0, maximum: 100 },
      taxRatePercent: { type: 'number', minimum: 0, maximum: 100 },
      notes: { type: ['string', 'null'], maxLength: 2000 },
      items: {
        type: 'array',
        minItems: 1,
        maxItems: 200,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['productId', 'quantity'],
          properties: {
            productId: positiveIdString,
            quantity: { type: 'number', exclusiveMinimum: 0 },
            unitPricePaise: { type: 'integer', minimum: 0 },
          },
        },
      },
    },
  },
};

export const postInvoiceSchema = {
  params: idParamSchema,
};

export const voidInvoiceSchema = {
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
