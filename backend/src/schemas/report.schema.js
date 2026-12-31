import { DATE_PATTERN } from '../lib/money.js';

const positiveIdString = { type: 'string', pattern: '^[1-9][0-9]*$' };

export const balancesReportSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      search: { type: 'string', maxLength: 200 },
      distributorId: positiveIdString,
      nonZeroOnly: { type: 'string', enum: ['true', 'false'] },
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
  },
};

export const customerStatementSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    required: ['customerId'],
    properties: {
      customerId: positiveIdString,
      fromDate: { type: 'string', pattern: DATE_PATTERN },
      toDate: { type: 'string', pattern: DATE_PATTERN },
    },
  },
};

export const paidBillsReportSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      distributorId: positiveIdString,
      customerId: positiveIdString,
      fromDate: { type: 'string', pattern: DATE_PATTERN },
      toDate: { type: 'string', pattern: DATE_PATTERN },
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
  },
};

export const deliverySheetReportSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    required: ['deliveryDate'],
    properties: {
      deliveryDate: { type: 'string', pattern: DATE_PATTERN },
      distributorId: positiveIdString,
    },
  },
};
