import { AppError } from './errors.js';

export const DATE_PATTERN = '^\\d{4}-\\d{2}-\\d{2}$';

export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function assertValidIsoDate(value, fieldName = 'date') {
  if (!isValidIsoDate(value)) {
    throw new AppError(400, `Invalid calendar date for ${fieldName}`, 'VALIDATION_ERROR');
  }
}

export function toQuantityThousandths(quantity) {
  const num = Number(quantity);
  if (!Number.isFinite(num) || num <= 0) {
    throw new AppError(400, 'Quantity must be greater than zero', 'VALIDATION_ERROR');
  }
  const thousandths = Math.round(num * 1000);
  if (Math.abs(num * 1000 - thousandths) > 1e-6) {
    throw new AppError(400, 'Quantity supports at most 3 decimal places', 'VALIDATION_ERROR');
  }
  if (thousandths > 999_999_999_999) {
    throw new AppError(400, 'Quantity exceeds maximum allowed value', 'VALIDATION_ERROR');
  }
  return thousandths;
}

export function toNonNegativeQuantityThousandths(quantity, fieldName = 'Quantity') {
  const num = Number(quantity);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(400, `${fieldName} cannot be negative`, 'VALIDATION_ERROR');
  }
  const thousandths = Math.round(num * 1000);
  if (Math.abs(num * 1000 - thousandths) > 1e-6) {
    throw new AppError(400, `${fieldName} supports at most 3 decimal places`, 'VALIDATION_ERROR');
  }
  if (thousandths > 999_999_999_999) {
    throw new AppError(400, `${fieldName} exceeds maximum allowed value`, 'VALIDATION_ERROR');
  }
  return thousandths;
}

export function formatQuantityFromThousandths(thousandths) {
  return (thousandths / 1000).toFixed(3);
}

export function computeLineTotalPaise(quantityThousandths, unitPricePaise) {
  if (!Number.isInteger(unitPricePaise) || unitPricePaise < 0) {
    throw new AppError(400, 'Unit price must be a non-negative integer in paise', 'VALIDATION_ERROR');
  }
  return Math.round((quantityThousandths * unitPricePaise) / 1000);
}

export function toPercentBasisPoints(percent, fieldName) {
  const num = Number(percent ?? 0);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new AppError(400, `${fieldName} must be between 0 and 100`, 'VALIDATION_ERROR');
  }
  const bps = Math.round(num * 100);
  if (Math.abs(num * 100 - bps) > 1e-6) {
    throw new AppError(400, `${fieldName} supports at most 2 decimal places`, 'VALIDATION_ERROR');
  }
  return bps;
}

/**
 * Confirmed business rule (A4):
 * - Optional bill-level discount: 'none' | 'fixed' (paise) | 'percent' (0..100%)
 * - Optional bill-level GST/tax rate: 0..100% applied to (subtotal - discount)
 * - Invariant: totalPaise = subtotalPaise - discountPaise + taxPaise
 */
export function computeInvoiceTotals({
  subtotalPaise,
  discountType = 'none',
  discountPaise = 0,
  discountPercent = 0,
  taxRatePercent = 0,
}) {
  if (!Number.isInteger(subtotalPaise) || subtotalPaise < 0) {
    throw new AppError(400, 'Subtotal must be a non-negative integer in paise', 'VALIDATION_ERROR');
  }

  let resolvedDiscountType = discountType;
  let resolvedDiscountPaise = 0;
  let resolvedDiscountBps = 0;

  if (resolvedDiscountType === 'none') {
    resolvedDiscountPaise = 0;
    resolvedDiscountBps = 0;
  } else if (resolvedDiscountType === 'fixed') {
    if (!Number.isInteger(discountPaise) || discountPaise < 0) {
      throw new AppError(400, 'Fixed discount must be a non-negative integer in paise', 'VALIDATION_ERROR');
    }
    if (discountPaise > subtotalPaise) {
      throw new AppError(400, 'Discount cannot exceed invoice subtotal', 'INVALID_DISCOUNT');
    }
    resolvedDiscountPaise = discountPaise;
    resolvedDiscountBps = 0;
  } else if (resolvedDiscountType === 'percent') {
    resolvedDiscountBps = toPercentBasisPoints(discountPercent, 'Discount percent');
    resolvedDiscountPaise = Math.round((subtotalPaise * resolvedDiscountBps) / 10_000);
  } else {
    throw new AppError(400, 'Invalid discount type', 'VALIDATION_ERROR');
  }

  const taxablePaise = subtotalPaise - resolvedDiscountPaise;
  const taxRateBps = toPercentBasisPoints(taxRatePercent, 'Tax rate percent');
  const taxPaise = Math.round((taxablePaise * taxRateBps) / 10_000);
  const totalPaise = taxablePaise + taxPaise;

  return {
    subtotalPaise,
    discountType: resolvedDiscountType,
    discountPercent: (resolvedDiscountBps / 100).toFixed(2),
    discountPaise: resolvedDiscountPaise,
    taxRatePercent: (taxRateBps / 100).toFixed(2),
    taxPaise,
    totalPaise,
  };
}
