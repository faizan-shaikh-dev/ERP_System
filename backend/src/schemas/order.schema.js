import { DATE_PATTERN } from '../lib/money.js';
import { idParamSchema } from '../lib/validation.js';

const positiveIdString = { type: 'string', pattern: '^[1-9][0-9]*$' };
const orderStatuses = ['booked', 'confirmed', 'dispatched', 'fulfilled', 'cancelled'];

export const listOrdersSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      search: { type: 'string', maxLength: 200 },
      distributorId: positiveIdString,
      customerId: positiveIdString,
      status: { type: 'string', enum: orderStatuses },
      fromDate: { type: 'string', pattern: DATE_PATTERN },
      toDate: { type: 'string', pattern: DATE_PATTERN },
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
  },
};

export const getOrderSchema = {
  params: idParamSchema,
};

export const createOrderSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['orderNumber', 'customerId', 'orderDate', 'items'],
    properties: {
      orderNumber: { type: 'string', minLength: 1, maxLength: 64 },
      customerId: positiveIdString,
      orderDate: { type: 'string', pattern: DATE_PATTERN },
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

export const updateOrderStatusSchema = {
  params: idParamSchema,
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['status'],
    properties: {
      status: { type: 'string', enum: orderStatuses },
      notes: { type: ['string', 'null'], maxLength: 2000 },
    },
  },
};
