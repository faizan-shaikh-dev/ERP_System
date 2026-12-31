import { idParamSchema, statusBodySchema } from '../lib/validation.js';

const positiveIdString = { type: 'string', pattern: '^[1-9][0-9]*$' };

export const listCustomersSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      search: { type: 'string', maxLength: 200 },
      distributorId: positiveIdString,
      isActive: { type: 'string', enum: ['true', 'false'] },
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
  },
};

export const getCustomerSchema = {
  params: idParamSchema,
};

export const createCustomerSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['accountNumber', 'name'],
    properties: {
      distributorId: { type: ['string', 'null'], pattern: '^[1-9][0-9]*$' },
      accountNumber: { type: 'string', minLength: 1, maxLength: 64 },
      legacyId: { type: ['string', 'null'], maxLength: 64 },
      name: { type: 'string', minLength: 1, maxLength: 200 },
      address: { type: ['string', 'null'], maxLength: 500 },
      area: { type: ['string', 'null'], maxLength: 200 },
      contactPhone: { type: ['string', 'null'], maxLength: 32 },
    },
  },
};

export const updateCustomerSchema = {
  params: idParamSchema,
  body: {
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    properties: {
      distributorId: { type: ['string', 'null'], pattern: '^[1-9][0-9]*$' },
      accountNumber: { type: 'string', minLength: 1, maxLength: 64 },
      legacyId: { type: ['string', 'null'], maxLength: 64 },
      name: { type: 'string', minLength: 1, maxLength: 200 },
      address: { type: ['string', 'null'], maxLength: 500 },
      area: { type: ['string', 'null'], maxLength: 200 },
      contactPhone: { type: ['string', 'null'], maxLength: 32 },
    },
  },
};

export const updateCustomerStatusSchema = {
  params: idParamSchema,
  body: statusBodySchema,
};
