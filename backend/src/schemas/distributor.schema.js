import { idParamSchema, statusBodySchema } from '../lib/validation.js';

export const listDistributorsSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      search: { type: 'string', maxLength: 200 },
      isActive: { type: 'string', enum: ['true', 'false'] },
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
  },
};

export const getDistributorSchema = {
  params: idParamSchema,
};

export const createDistributorSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['name'],
    properties: {
      accountNumber: { type: ['string', 'null'], maxLength: 64 },
      name: { type: 'string', minLength: 1, maxLength: 200 },
      fromArea: { type: ['string', 'null'], maxLength: 200 },
      toArea: { type: ['string', 'null'], maxLength: 200 },
      vanNumber: { type: ['string', 'null'], maxLength: 64 },
      contactPhone: { type: ['string', 'null'], maxLength: 32 },
    },
  },
};

export const updateDistributorSchema = {
  params: idParamSchema,
  body: {
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    properties: {
      accountNumber: { type: ['string', 'null'], maxLength: 64 },
      name: { type: 'string', minLength: 1, maxLength: 200 },
      fromArea: { type: ['string', 'null'], maxLength: 200 },
      toArea: { type: ['string', 'null'], maxLength: 200 },
      vanNumber: { type: ['string', 'null'], maxLength: 64 },
      contactPhone: { type: ['string', 'null'], maxLength: 32 },
    },
  },
};

export const updateDistributorStatusSchema = {
  params: idParamSchema,
  body: statusBodySchema,
};
