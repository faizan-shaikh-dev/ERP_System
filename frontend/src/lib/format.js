const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatPaise(paise) {
  return inrFormatter.format(paise / 100);
}

export function paiseToInput(paise) {
  return (paise / 100).toFixed(2);
}

export function parseRupeesToPaise(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    throw new Error('Enter a valid non-negative rupee amount (up to 2 decimal places).');
  }
  const [rupeesPart, paisePart = ''] = trimmed.split('.');
  return Number(rupeesPart) * 100 + Number(paisePart.padEnd(2, '0'));
}

export function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computePreviewTotals(
  subtotalPaise,
  discountType,
  discountPaiseInput,
  discountPercentInput,
  taxRatePercentInput,
) {
  let discountPaise = 0;
  if (discountType === 'fixed') {
    discountPaise = Math.min(Math.max(0, discountPaiseInput), subtotalPaise);
  } else if (discountType === 'percent') {
    const bps = Math.round(Math.min(100, Math.max(0, discountPercentInput)) * 100);
    discountPaise = Math.round((subtotalPaise * bps) / 10_000);
  }
  const taxablePaise = Math.max(0, subtotalPaise - discountPaise);
  const taxBps = Math.round(Math.min(100, Math.max(0, taxRatePercentInput)) * 100);
  const taxPaise = Math.round((taxablePaise * taxBps) / 10_000);
  return {
    subtotalPaise,
    discountPaise,
    taxPaise,
    totalPaise: taxablePaise + taxPaise,
  };
}
