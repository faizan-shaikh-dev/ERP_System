export function sanitizeLogText(value, maxLength = 500) {
  if (typeof value !== 'string') return undefined;
  const cleaned = value
    .replace(/mysql:\/\/[^\s'"]+/gi, 'mysql://[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[REDACTED_JWT]')
    .replace(/\$argon2[a-z0-9$,.=+/-]+/gi, '[REDACTED_HASH]')
    .replace(/(password|secret|token|cookie|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]');
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength)}...[truncated]` : cleaned;
}

/**
 * Extracts safe diagnostic metadata for server-side logs.
 * Never includes SQL query text, bound parameters, request bodies, headers, hashes, or secrets.
 */
export function serializeErrorForLog(error) {
  if (!error || typeof error !== 'object') {
    return { name: 'Error', message: sanitizeLogText(String(error)) ?? 'Unknown error' };
  }

  return {
    name: typeof error.name === 'string' ? error.name : 'Error',
    code: typeof error.code === 'string' ? error.code : undefined,
    errno: typeof error.errno === 'number' ? error.errno : undefined,
    sqlState: typeof error.sqlState === 'string' ? error.sqlState : undefined,
    message: sanitizeLogText(error.message) ?? 'Unexpected error',
    sqlMessage: sanitizeLogText(error.sqlMessage),
    stack: sanitizeLogText(error.stack, 4000),
  };
}

export class AppError extends Error {
  constructor(statusCode, message, code = 'APP_ERROR') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function mapDatabaseError(error) {
  if (!error || !error.code) return null;

  switch (error.code) {
    case 'ER_DUP_ENTRY':
      return new AppError(409, 'A record with the same unique value already exists', 'CONFLICT');
    case 'ER_ROW_IS_REFERENCED_2':
      return new AppError(409, 'Record is referenced by existing transactions and cannot be removed', 'REFERENCED');
    case 'ER_NO_REFERENCED_ROW_2':
      return new AppError(400, 'Referenced record does not exist', 'INVALID_REFERENCE');
    case 'ER_CHECK_CONSTRAINT_VIOLATED':
      return new AppError(400, 'Record violates a data integrity constraint', 'CONSTRAINT_VIOLATION');
    case 'ER_DATA_TOO_LONG':
      return new AppError(400, 'One or more fields exceed the allowed length', 'DATA_TOO_LONG');
    case 'ER_SIGNAL_EXCEPTION':
      return new AppError(409, error.sqlMessage || 'Operation is not allowed', 'IMMUTABLE_RECORD');
    default:
      return null;
  }
}
