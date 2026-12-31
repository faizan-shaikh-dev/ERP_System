import { idParamSchema, statusBodySchema } from '../lib/validation.js';

const productCategories = ['water', 'milk', 'other'];

export const listProductsSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      search: { type: 'string', maxLength: 200 },
      category: { type: 'string', enum: productCategories },
      isActive: { type: 'string', enum: ['true', 'false'] },
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
  },
};

export const getProductSchema = {
  params: idParamSchema,
};

export const createProductSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['name', 'unitName'],
    properties: {
      sku: { type: ['string', 'null'], maxLength: 64 },
      name: { type: 'string', minLength: 1, maxLength: 200 },
      unitName: { type: 'string', minLength: 1, maxLength: 64 },
      category: { type: 'string', enum: productCategories },
      defaultPricePaise: { type: 'integer', minimum: 0 },
    },
  },
};

export const updateProductSchema = {
  params: idParamSchema,
  body: {
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    properties: {
      sku: { type: ['string', 'null'], maxLength: 64 },
      name: { type: 'string', minLength: 1, maxLength: 200 },
      unitName: { type: 'string', minLength: 1, maxLength: 64 },
      category: { type: 'string', enum: productCategories },
      defaultPricePaise: { type: 'integer', minimum: 0 },
    },
  },
};

export const updateProductStatusSchema = {
  params: idParamSchema,
  body: statusBodySchema,
};
