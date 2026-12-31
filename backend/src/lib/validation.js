export const idParamSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['id'],
  properties: {
    id: { type: 'string', pattern: '^[1-9][0-9]*$' },
  },
};

export const statusBodySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['isActive'],
  properties: {
    isActive: { type: 'boolean' },
  },
};

export function parsePagination(query = {}) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 25 : Number(query.limit);
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  const safeLimit = Number.isInteger(limit) && limit >= 1 && limit <= 100 ? limit : 25;
  return {
    page: safePage,
    limit: safeLimit,
    offset: (safePage - 1) * safeLimit,
  };
}

export function buildPaginatedResponse(items, total, page, limit) {
  const totalCount = Number(total);
  return {
    items,
    pagination: {
      page,
      limit,
      total: totalCount,
      totalPages: totalCount === 0 ? 0 : Math.ceil(totalCount / limit),
    },
  };
}

export function normalizeRequiredText(value) {
  if (typeof value !== 'string') return '';
  return value.trim();
}

export function normalizeOptionalText(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function escapeLike(value) {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

export function parseOptionalBoolean(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return undefined;
}
