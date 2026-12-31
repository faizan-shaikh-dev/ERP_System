import { formatPaise } from './format.js';

export function normalizeWhatsAppPhone(rawPhone) {
  const digits = String(rawPhone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

const WHATSAPP_LABELS = {
  en: {
    header: '*Madhukar Aqua Pure Water — Milk & Water Supply*',
    bill: 'Bill #',
    date: 'Date',
    customer: 'Customer',
    water: 'Water',
    milk: 'Milk',
    subtotal: 'Subtotal',
    discount: 'Discount',
    tax: 'GST/Tax',
    total: 'Total',
    paid: 'Paid',
    due: 'Balance Due',
    statusVoid: 'Status: VOID',
    statusDraft: 'Status: DRAFT (Estimate)',
    notes: 'Notes',
    thanks: 'Thank you!',
  },
  hi: {
    header: '*मधुकर एक्वा प्योर वॉटर — पानी व दूध सप्लाई*',
    bill: 'बिल क्र.',
    date: 'तारीख',
    customer: 'ग्राहक',
    water: 'पानी',
    milk: 'दूध',
    subtotal: 'उप-कुल',
    discount: 'छूट',
    tax: 'GST/टैक्स',
    total: 'कुल राशि',
    paid: 'जमा',
    due: 'बाकी राशि',
    statusVoid: 'स्थिति: रद्द (VOID)',
    statusDraft: 'स्थिति: ड्राफ्ट (अनुमान)',
    notes: 'नोट्स',
    thanks: 'धन्यवाद!',
  },
  mr: {
    header: '*मधुकर अ‍ॅक्वा प्युअर वॉटर — पाणी व दूध पुरवठा*',
    bill: 'बिल क्र.',
    date: 'दिनांक',
    customer: 'ग्राहक',
    water: 'पाणी',
    milk: 'दूध',
    subtotal: 'उप-एकूण',
    discount: 'सवलत',
    tax: 'GST/कर',
    total: 'एकूण रक्कम',
    paid: 'जमा',
    due: 'बाकी रक्कम',
    statusVoid: 'स्थिती: रद्द (VOID)',
    statusDraft: 'स्थिती: मसुदा (अंदाज)',
    notes: 'टीप',
    thanks: 'धन्यवाद!',
  },
};

export function buildInvoiceWhatsAppMessage(invoice, lang = 'en') {
  const L = WHATSAPP_LABELS[lang] ?? WHATSAPP_LABELS.en;
  const lines = [
    L.header,
    `${L.bill}: ${invoice.billNumber}`,
    `${L.date}: ${invoice.invoiceDate}`,
    `${L.customer}: ${invoice.customerName} (${invoice.customerAccountNumber})`,
    '--------------------------------',
  ];

  for (const item of invoice.items ?? []) {
    const tag = item.productCategory === 'milk'
      ? `[${L.milk}] `
      : item.productCategory === 'water'
        ? `[${L.water}] `
        : '';
    lines.push(
      `${tag}${item.productName}: ${item.quantity} ${item.unitName} × ${formatPaise(item.unitPricePaise)} = ${formatPaise(item.lineTotalPaise)}`,
    );
  }

  lines.push('--------------------------------');
  lines.push(`${L.subtotal}: ${formatPaise(invoice.subtotalPaise)}`);
  if (invoice.discountPaise > 0) {
    const discLabel = invoice.discountType === 'percent'
      ? `${L.discount} (${invoice.discountPercent}%)`
      : L.discount;
    lines.push(`${discLabel}: -${formatPaise(invoice.discountPaise)}`);
  }
  if (invoice.taxPaise > 0) {
    lines.push(`${L.tax} (${invoice.taxRatePercent}%): +${formatPaise(invoice.taxPaise)}`);
  }
  lines.push(`*${L.total}: ${formatPaise(invoice.totalPaise)}*`);

  if (invoice.status === 'void') {
    lines.push(`${L.statusVoid} (${invoice.voidReason ?? ''})`);
  } else if (invoice.status === 'draft') {
    lines.push(L.statusDraft);
  } else {
    const paid = invoice.paidPaise ?? 0;
    const due = invoice.duePaise ?? invoice.totalPaise;
    lines.push(`${L.paid}: ${formatPaise(paid)}`);
    lines.push(`*${L.due}: ${formatPaise(due)}*`);
  }

  if (invoice.notes) {
    lines.push(`${L.notes}: ${invoice.notes}`);
  }
  lines.push('', L.thanks);

  return lines.join('\n');
}

export function buildWhatsAppUrl(rawPhone, message) {
  const phone = normalizeWhatsAppPhone(rawPhone);
  const encoded = encodeURIComponent(message);
  return phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
