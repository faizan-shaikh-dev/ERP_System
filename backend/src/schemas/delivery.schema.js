import { DATE_PATTERN } from '../lib/money.js';
import { idParamSchema } from '../lib/validation.js';

const positiveIdString = { type: 'string', pattern: '^[1-9][0-9]*$' };
const runStatuses = ['planned', 'in_progress', 'completed', 'cancelled'];
const stopStatuses = ['pending', 'delivered', 'partial', 'skipped'];

export const listDeliveriesSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      search: { type: 'string', maxLength: 200 },
      distributorId: positiveIdString,
      status: { type: 'string', enum: runStatuses },
      fromDate: { type: 'string', pattern: DATE_PATTERN },
      toDate: { type: 'string', pattern: DATE_PATTERN },
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
  },
};

export const getDeliverySchema = {
  params: idParamSchema,
};

export const createDeliverySchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['runNumber', 'distributorId', 'deliveryDate'],
    properties: {
      runNumber: { type: 'string', minLength: 1, maxLength: 64 },
      distributorId: positiveIdString,
      deliveryDate: { type: 'string', pattern: DATE_PATTERN },
      notes: { type: ['string', 'null'], maxLength: 2000 },
      stops: {
        type: 'array',
        maxItems: 500,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['customerId', 'stopNumber'],
          properties: {
            customerId: positiveIdString,
            invoiceId: { type: ['string', 'null'], pattern: '^[1-9][0-9]*$' },
            stopNumber: { type: 'integer', minimum: 1 },
            deliveredQuantity: { type: 'number', minimum: 0 },
            milkQuantity: { type: 'number', minimum: 0 },
            emptyCansReturned: { type: 'number', minimum: 0 },
            cashCollectedPaise: { type: 'integer', minimum: 0 },
            status: { type: 'string', enum: stopStatuses },
            notes: { type: ['string', 'null'], maxLength: 2000 },
          },
        },
      },
    },
  },
};

export const updateDeliveryStatusSchema = {
  params: idParamSchema,
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['status'],
    properties: {
      status: { type: 'string', enum: runStatuses },
      notes: { type: ['string', 'null'], maxLength: 2000 },
    },
  },
};

export const updateDeliveryStopSchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'stopId'],
    properties: {
      id: positiveIdString,
      stopId: positiveIdString,
    },
  },
  body: {
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    properties: {
      deliveredQuantity: { type: 'number', minimum: 0 },
      milkQuantity: { type: 'number', minimum: 0 },
      emptyCansReturned: { type: 'number', minimum: 0 },
      cashCollectedPaise: { type: 'integer', minimum: 0 },
      status: { type: 'string', enum: stopStatuses },
      notes: { type: ['string', 'null'], maxLength: 2000 },
    },
  },
};
