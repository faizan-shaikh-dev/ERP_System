import { useCallback, useEffect, useState } from 'react';
import { apiRequest, buildQuery } from '../api/client.js';
import { AlertBanner, LoadingState, Modal, PaginationControls, StatusBadge } from '../components/ui.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import {
  computePreviewTotals,
  formatPaise,
  paiseToInput,
  parseRupeesToPaise,
  todayIsoDate,
} from '../lib/format.js';
import { buildInvoiceWhatsAppMessage, buildWhatsAppUrl } from '../lib/whatsapp.js';

export function InvoicesPage() {
  const { t, lang, statusLabel } = useLanguage();
  const [data, setData] = useState(null);
  const [distributors, setDistributors] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [saving, setSaving] = useState(false);

  const [selectedDistributorId, setSelectedDistributorId] = useState('');
  const [accountNoSearch, setAccountNoSearch] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayIsoDate());
  const [invoiceStatus, setInvoiceStatus] = useState('posted');
  const [discountType, setDiscountType] = useState('none');
  const [discountFixedRupees, setDiscountFixedRupees] = useState('0.00');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [taxRatePercent, setTaxRatePercent] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([{ productId: '', quantity: '1', unitPriceRupees: '' }]);

  const [viewing, setViewing] = useState(null);
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [copiedBill, setCopiedBill] = useState(false);
  const [voidTarget, setVoidTarget] = useState(null);
  const [voidReason, setVoidReason] = useState('');

  const loadRefs = useCallback(async () => {
    try {
      const [distRes, custRes, prodRes] = await Promise.all([
        apiRequest('/api/distributors?isActive=true&limit=100'),
        apiRequest('/api/customers?isActive=true&limit=100'),
        apiRequest('/api/products?isActive=true&limit=100'),
      ]);
      setDistributors(distRes.items);
      setCustomers(custRes.items);
      setProducts(prodRes.items);
    } catch {
      // handled on main load
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest(
        `/api/invoices${buildQuery({ distributorId: selectedDistributorId, search, status: statusFilter, page, limit: 20 })}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load invoices.');
    } finally {
      setLoading(false);
    }
  }, [selectedDistributorId, search, statusFilter, page]);

  useEffect(() => { void loadRefs(); }, [loadRefs]);
  useEffect(() => { void load(); }, [load]);

  const filteredCustomers = selectedDistributorId
    ? customers.filter((c) => c.distributorId === selectedDistributorId)
    : customers;

  const handleDistributorPick = (distId) => {
    setSelectedDistributorId(distId);
    setPage(1);
    if (!distId) {
      setCustomerId('');
      setAccountNoSearch('');
      return;
    }
    const matching = customers.filter((c) => c.distributorId === distId);
    if (matching.length === 1) {
      setCustomerId(matching[0].id);
      setAccountNoSearch(matching[0].accountNumber);
    } else {
      setCustomerId('');
      setAccountNoSearch('');
    }
  };

  const handleAccountLookup = () => {
    setError(null);
    const term = accountNoSearch.trim().toLowerCase();
    if (!term) {
      setError(t('billing.enterAccountPrompt'));
      return;
    }
    const found = filteredCustomers.find((c) => c.accountNumber.toLowerCase() === term)
      ?? customers.find((c) => c.accountNumber.toLowerCase() === term);
    if (!found) {
      setError(`${t('accountNo')} "${accountNoSearch.trim()}" — ${t('customers.empty')}`);
      return;
    }
    if (found.distributorId) setSelectedDistributorId(found.distributorId);
    setCustomerId(found.id);
    setSuccess(`${t('customer')}: ${found.name} (${found.accountNumber})`);
  };

  const handleCustomerPick = (id) => {
    setCustomerId(id);
    const c = customers.find((row) => row.id === id);
    if (c) {
      setAccountNoSearch(c.accountNumber);
      if (c.distributorId && !selectedDistributorId) {
        setSelectedDistributorId(c.distributorId);
      }
    }
  };

  const updateLine = (idx, patch) => {
    setLines((prev) => prev.map((line, i) => (i === idx ? { ...line, ...patch } : line)));
  };

  const handleProductPick = (idx, productId) => {
    const product = products.find((p) => p.id === productId);
    updateLine(idx, {
      productId,
      unitPriceRupees: product ? paiseToInput(product.defaultPricePaise) : '',
    });
  };

  let previewSubtotalPaise = 0;
  for (const line of lines) {
    const qty = Number(line.quantity);
    let pricePaise = 0;
    try {
      pricePaise = line.unitPriceRupees.trim() ? parseRupeesToPaise(line.unitPriceRupees) : 0;
    } catch {
      pricePaise = 0;
    }
    if (Number.isFinite(qty) && qty > 0) {
      previewSubtotalPaise += Math.round((Math.round(qty * 1000) * pricePaise) / 1000);
    }
  }
  let previewFixedDiscPaise = 0;
  try {
    previewFixedDiscPaise = parseRupeesToPaise(discountFixedRupees);
  } catch {
    previewFixedDiscPaise = 0;
  }
  const preview = computePreviewTotals(
    previewSubtotalPaise,
    discountType,
    previewFixedDiscPaise,
    Number(discountPercent) || 0,
    Number(taxRatePercent) || 0,
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const items = lines.map((line) => ({
        productId: line.productId,
        quantity: Number(line.quantity),
        unitPricePaise: line.unitPriceRupees.trim() ? parseRupeesToPaise(line.unitPriceRupees) : undefined,
      }));
      const body = {
        billNumber: billNumber.trim(),
        customerId,
        invoiceDate,
        status: invoiceStatus,
        discountType,
        taxRatePercent: Number(taxRatePercent) || 0,
        notes: notes.trim() || null,
        items,
      };
      if (discountType === 'fixed') body.discountPaise = parseRupeesToPaise(discountFixedRupees);
      if (discountType === 'percent') body.discountPercent = Number(discountPercent) || 0;

      const res = await apiRequest('/api/invoices', { method: 'POST', body });
      setSuccess(
        `${t('billNo')} ${res.invoice.billNumber} — ${t('total')}: ${formatPaise(res.invoice.totalPaise)} | ${t('balance')}: ${formatPaise(res.customerBalancePaise)}`,
      );
      setViewing(res.invoice);
      setWhatsappPhone(res.invoice.customerContactPhone ?? '');
      setBillNumber('');
      setNotes('');
      setDiscountType('none');
      setDiscountFixedRupees('0.00');
      setDiscountPercent('0');
      setTaxRatePercent('0');
      setLines([{ productId: '', quantity: '1', unitPriceRupees: '' }]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleView = async (id) => {
    setError(null);
    setCopiedBill(false);
    try {
      const res = await apiRequest(`/api/invoices/${id}`);
      setViewing(res.invoice);
      setWhatsappPhone(res.invoice.customerContactPhone ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load invoice.');
    }
  };

  const handleSendWhatsApp = () => {
    if (!viewing) return;
    const message = buildInvoiceWhatsAppMessage(viewing, lang);
    const url = buildWhatsAppUrl(whatsappPhone, message);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopyBillText = async () => {
    if (!viewing) return;
    try {
      const message = buildInvoiceWhatsAppMessage(viewing, lang);
      await navigator.clipboard.writeText(message);
      setCopiedBill(true);
      setTimeout(() => setCopiedBill(false), 2500);
    } catch {
      setError(t('copyFailed'));
    }
  };

  const handlePostDraft = async (inv) => {
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest(`/api/invoices/${inv.id}/post`, { method: 'POST' });
      setSuccess(`${inv.billNumber} → ${statusLabel('posted')} | ${t('balance')}: ${formatPaise(res.customerBalancePaise)}`);
      setViewing(res.invoice);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post invoice.');
    }
  };

  const handleVoidSubmit = async (e) => {
    e.preventDefault();
    if (!voidTarget) return;
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest(`/api/invoices/${voidTarget.id}/void`, {
        method: 'POST',
        body: { reason: voidReason.trim() },
      });
      setSuccess(`${voidTarget.billNumber} → ${statusLabel('void')} | ${t('balance')}: ${formatPaise(res.customerBalancePaise)}`);
      setVoidTarget(null);
      setVoidReason('');
      if (viewing?.id === res.invoice.id) setViewing(res.invoice);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to void invoice.');
    }
  };

  return (
    <>
      {error && <AlertBanner kind="error" message={error} onClose={() => setError(null)} />}
      {success && <AlertBanner kind="success" message={success} onClose={() => setSuccess(null)} />}

      <div className="card no-print">
        <div className="card-header">
          <h2 className="card-title">{t('billing.title')}</h2>
        </div>

        <div className="card-body">
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="section-heading">
              <span aria-hidden="true">✎</span>
              <span>{t('billing.customerDetail')}</span>
            </div>

            <div className="classic-form">
              <div className="classic-row">
                <label htmlFor="inv-dist">{t('billing.selectDistributor')}</label>
                <select id="inv-dist" value={selectedDistributorId} onChange={(e) => handleDistributorPick(e.target.value)}>
                  <option value="">{t('allDistributors')}</option>
                  {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>

              <div className="classic-row">
                <label htmlFor="inv-acc-search">{t('accountNo')} :</label>
                <input id="inv-acc-search" value={accountNoSearch} onChange={(e) => setAccountNoSearch(e.target.value)} placeholder={t('billing.accountPlaceholder')} />
              </div>

              <div className="classic-row">
                <label htmlFor="inv-num">{t('billNo')} :</label>
                <input id="inv-num" value={billNumber} onChange={(e) => setBillNumber(e.target.value)} placeholder={t('billing.billPlaceholder')} required />
              </div>

              <div className="classic-actions">
                <button type="button" className="btn btn-primary" onClick={handleAccountLookup}>{t('search')}</button>
              </div>

              <div className="classic-row">
                <label htmlFor="inv-cust">{t('name')} :</label>
                <select id="inv-cust" value={customerId} onChange={(e) => handleCustomerPick(e.target.value)} required>
                  <option value="">{t('selectCustomer')}</option>
                  {filteredCustomers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.accountNumber})</option>)}
                </select>
              </div>

              <div className="classic-row">
                <label htmlFor="inv-date">{t('billing.billDate')}</label>
                <input id="inv-date" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} required />
              </div>

              <div className="classic-row">
                <label htmlFor="inv-status">{t('billing.saveAs')}</label>
                <select id="inv-status" value={invoiceStatus} onChange={(e) => setInvoiceStatus(e.target.value)}>
                  <option value="posted">{t('billing.savePosted')}</option>
                  <option value="draft">{t('billing.saveDraft')}</option>
                </select>
              </div>
            </div>

            <div className="section-heading">
              <span aria-hidden="true">✎</span>
              <span>{t('billing.itemsHeading')}</span>
            </div>

            <div className="table-wrap">
              <table className="line-items-table">
                <thead>
                  <tr>
                    <th style={{ minWidth: 200 }}>{t('billing.productCol')}</th>
                    <th style={{ width: 95 }}>{t('qty')} *</th>
                    <th style={{ width: 120 }}>{t('rate')} *</th>
                    <th className="num" style={{ width: 110 }}>{t('amount')}</th>
                    <th style={{ width: 90 }}>{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, idx) => {
                    let lineTotal = 0;
                    try {
                      const q = Number(line.quantity);
                      const p = line.unitPriceRupees.trim() ? parseRupeesToPaise(line.unitPriceRupees) : 0;
                      if (Number.isFinite(q) && q > 0) lineTotal = Math.round((Math.round(q * 1000) * p) / 1000);
                    } catch {
                      lineTotal = 0;
                    }
                    return (
                      <tr key={idx}>
                        <td>
                          <select value={line.productId} onChange={(e) => handleProductPick(idx, e.target.value)} required style={{ width: '100%' }}>
                            <option value="">{t('selectProduct')}</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                [{statusLabel(p.category ?? 'water')}] {p.name} ({p.unitName})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input type="number" step="0.001" min="0.001" value={line.quantity} onChange={(e) => updateLine(idx, { quantity: e.target.value })} required style={{ width: '100%' }} />
                        </td>
                        <td>
                          <input value={line.unitPriceRupees} onChange={(e) => updateLine(idx, { unitPriceRupees: e.target.value })} required style={{ width: '100%' }} />
                        </td>
                        <td className="num">{formatPaise(lineTotal)}</td>
                        <td>
                          <button type="button" className="btn btn-sm" disabled={lines.length === 1} onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}>
                            {t('remove')}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="bill-bottom-grid">
              <div className="bill-controls-col">
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="inv-disc-type">{t('billing.discountType')}</label>
                    <select id="inv-disc-type" value={discountType} onChange={(e) => setDiscountType(e.target.value)}>
                      <option value="none">{t('billing.none')}</option>
                      <option value="fixed">{t('billing.fixed')}</option>
                      <option value="percent">{t('billing.percent')}</option>
                    </select>
                  </div>
                  {discountType === 'fixed' && (
                    <div className="field">
                      <label htmlFor="inv-disc-fixed">{t('billing.discountAmount')}</label>
                      <input id="inv-disc-fixed" value={discountFixedRupees} onChange={(e) => setDiscountFixedRupees(e.target.value)} />
                    </div>
                  )}
                  {discountType === 'percent' && (
                    <div className="field">
                      <label htmlFor="inv-disc-pct">{t('billing.discountPercent')}</label>
                      <input id="inv-disc-pct" type="number" step="0.01" min="0" max="100" value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)} />
                    </div>
                  )}
                  <div className="field">
                    <label htmlFor="inv-tax">{t('tax')} (%)</label>
                    <input id="inv-tax" type="number" step="0.01" min="0" max="100" value={taxRatePercent} onChange={(e) => setTaxRatePercent(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="inv-notes">{t('notes')}</label>
                    <input id="inv-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
                  </div>
                </div>
                <div className="btn-row">
                  <button type="button" className="btn" onClick={() => setLines((prev) => [...prev, { productId: '', quantity: '1', unitPriceRupees: '' }])}>
                    {t('billing.addLine')}
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    {saving ? t('saving') : invoiceStatus === 'posted' ? t('billing.addEntryPost') : t('billing.saveDraftBtn')}
                  </button>
                </div>
              </div>

              <div className="totals-box">
                <div className="totals-row"><span>{t('subtotal')}</span><span>{formatPaise(preview.subtotalPaise)}</span></div>
                <div className="totals-row"><span>{t('discount')}</span><span>- {formatPaise(preview.discountPaise)}</span></div>
                <div className="totals-row"><span>{t('tax')} ({taxRatePercent || 0}%)</span><span>+ {formatPaise(preview.taxPaise)}</span></div>
                <div className="totals-row grand"><span>{t('netAmount')}</span><span>{formatPaise(preview.totalPaise)}</span></div>
                <span style={{ fontSize: 11, color: '#4b5e78' }}>{t('billing.serverNote')}</span>
              </div>
            </div>
          </form>
        </div>
      </div>

      <div className="card no-print">
        <div className="card-header">
          <h2 className="card-title">{t('billing.billsList')}</h2>
          <div className="toolbar">
            <div className="field">
              <label htmlFor="inv-list-dist">{t('distributor')}</label>
              <select id="inv-list-dist" value={selectedDistributorId} onChange={(e) => handleDistributorPick(e.target.value)}>
                <option value="">{t('all')}</option>
                {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="inv-search">{t('search')}</label>
              <input id="inv-search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
            <div className="field">
              <label htmlFor="inv-status-filter">{t('status')}</label>
              <select id="inv-status-filter" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                <option value="">{t('all')}</option>
                <option value="posted">{statusLabel('posted')}</option>
                <option value="draft">{statusLabel('draft')}</option>
                <option value="void">{statusLabel('void')}</option>
              </select>
            </div>
          </div>
        </div>

        {loading ? <LoadingState /> : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('billNo')}</th>
                    <th>{t('dateLabel')}</th>
                    <th>{t('customer')}</th>
                    <th>{t('status')}</th>
                    <th className="num">{t('netAmount')}</th>
                    <th className="num">{t('paid')}</th>
                    <th className="num">{t('balance')}</th>
                    <th>{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(!data || data.items.length === 0) ? (
                    <tr><td colSpan={8} className="empty-state">{t('billing.noBills')}</td></tr>
                  ) : data.items.map((inv) => (
                    <tr key={inv.id}>
                      <td className="mono">{inv.billNumber}</td>
                      <td>{inv.invoiceDate}</td>
                      <td><strong>{inv.customerName}</strong></td>
                      <td><StatusBadge status={inv.status} /></td>
                      <td className="num">{formatPaise(inv.totalPaise)}</td>
                      <td className="num">{formatPaise(inv.paidPaise ?? 0)}</td>
                      <td className="num">{formatPaise(inv.status === 'void' ? 0 : (inv.duePaise ?? inv.totalPaise))}</td>
                      <td>
                        <div className="btn-row">
                          <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleView(inv.id)}>{t('billing.billWhatsApp')}</button>
                          {inv.status === 'draft' && (
                            <button type="button" className="btn btn-sm" onClick={() => void handlePostDraft(inv)}>{t('billing.post')}</button>
                          )}
                          {inv.status !== 'void' && (
                            <button type="button" className="btn btn-sm btn-danger" onClick={() => { setVoidTarget(inv); setVoidReason(''); }}>{t('billing.voidBtn')}</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data && (
              <PaginationControls
                page={data.pagination.page}
                totalPages={data.pagination.totalPages}
                total={data.pagination.total}
                onPageChange={setPage}
              />
            )}
          </>
        )}
      </div>

      {viewing && (
        <Modal title={`${t('billNo')} ${viewing.billNumber}`} onClose={() => setViewing(null)}>
          <div className="print-doc">
            <div className="print-doc-header">
              <div>
                <h2 style={{ fontSize: 20, color: '#08398a' }}>{t('brandTitle')}</h2>
                <p style={{ fontSize: 12, color: '#4b5e78' }}>{t('billing.invoiceSubtitle')}</p>
              </div>
              <div className="print-doc-meta">
                <div><strong>{t('billNo')}:</strong> <span className="mono">{viewing.billNumber}</span></div>
                <div><strong>{t('dateLabel')}:</strong> {viewing.invoiceDate}</div>
                <div className="no-print" style={{ marginTop: 4 }}><StatusBadge status={viewing.status} /></div>
              </div>
            </div>

            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div><strong>{t('customer')}:</strong> {viewing.customerName}</div>
              <div><strong>{t('accountNo')}:</strong> <span className="mono">{viewing.customerAccountNumber}</span></div>
              <div><strong>{t('phone')}:</strong> <span className="mono">{viewing.customerContactPhone ?? '—'}</span></div>
              {viewing.notes && <div><strong>{t('notes')}:</strong> {viewing.notes}</div>}
              {viewing.voidReason && <div style={{ gridColumn: '1 / -1', color: '#991b1b' }}><strong>{t('billing.voidReason')}:</strong> {viewing.voidReason}</div>}
            </div>

            <div className="table-wrap" style={{ marginBottom: 14 }}>
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t('product')}</th>
                    <th>{t('unit')}</th>
                    <th className="num">{t('qty')}</th>
                    <th className="num">{t('rate')}</th>
                    <th className="num">{t('amount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(viewing.items ?? []).map((item, idx) => (
                    <tr key={item.id}>
                      <td>{idx + 1}</td>
                      <td>
                        {item.productName}
                        {item.productCategory && (
                          <span style={{ marginLeft: 6 }}><StatusBadge status={item.productCategory} /></span>
                        )}
                      </td>
                      <td>{item.unitName}</td>
                      <td className="num">{item.quantity}</td>
                      <td className="num">{formatPaise(item.unitPricePaise)}</td>
                      <td className="num">{formatPaise(item.lineTotalPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="totals-box">
              <div className="totals-row"><span>{t('subtotal')}</span><span>{formatPaise(viewing.subtotalPaise)}</span></div>
              {viewing.discountPaise > 0 && (
                <div className="totals-row">
                  <span>{t('discount')} {viewing.discountType === 'percent' ? `(${viewing.discountPercent}%)` : ''}</span>
                  <span>- {formatPaise(viewing.discountPaise)}</span>
                </div>
              )}
              {viewing.taxPaise > 0 && (
                <div className="totals-row"><span>{t('tax')} ({viewing.taxRatePercent}%)</span><span>+ {formatPaise(viewing.taxPaise)}</span></div>
              )}
              <div className="totals-row grand"><span>{t('netAmount')}</span><span>{formatPaise(viewing.totalPaise)}</span></div>
              {viewing.status !== 'void' && (
                <>
                  <div className="totals-row"><span>{t('paid')}</span><span>{formatPaise(viewing.paidPaise ?? 0)}</span></div>
                  <div className="totals-row"><span>{t('balanceDue')}</span><span>{formatPaise(viewing.duePaise ?? viewing.totalPaise)}</span></div>
                </>
              )}
            </div>

            <div className="sig-row">
              <div className="sig-col"><div className="sig-box" /><span className="sig-label">{t('billing.customerSig')}</span></div>
              <div className="sig-col"><div className="sig-box" /><span className="sig-label">{t('billing.authSig')}</span></div>
            </div>
          </div>

          <div className="no-print modal-actions-bar">
            <div className="toolbar">
              <div className="field wa-phone-field">
                <label htmlFor="wa-phone">{t('billing.whatsappNumber')}</label>
                <input id="wa-phone" value={whatsappPhone} onChange={(e) => setWhatsappPhone(e.target.value)} placeholder={t('billing.whatsappPlaceholder')} />
              </div>
              <button type="button" className="btn btn-primary" style={{ background: '#16803d', borderColor: '#69db92', color: '#fff' }} onClick={handleSendWhatsApp}>
                {t('billing.sendWhatsApp')}
              </button>
              <button type="button" className="btn" onClick={() => void handleCopyBillText()}>
                {copiedBill ? t('copied') : t('billing.copyBillText')}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>{t('printSavePdf')}</button>
              {viewing.status === 'draft' && (
                <button type="button" className="btn" onClick={() => void handlePostDraft(viewing)}>{t('billing.post')}</button>
              )}
            </div>
            <span className="field-hint" style={{ color: '#4b5e78' }}>{t('billing.whatsappHint')}</span>
          </div>
        </Modal>
      )}

      {voidTarget && (
        <Modal title={`${t('billing.voidTitle')} ${voidTarget.billNumber}`} onClose={() => setVoidTarget(null)}>
          <form onSubmit={handleVoidSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <AlertBanner kind="info" message={t('billing.voidWarning')} />
            <div className="field">
              <label htmlFor="void-reason">{t('reason')} *</label>
              <input id="void-reason" value={voidReason} onChange={(e) => setVoidReason(e.target.value)} required />
            </div>
            <div className="btn-row">
              <button type="submit" className="btn btn-danger">{t('billing.confirmVoid')}</button>
              <button type="button" className="btn" onClick={() => setVoidTarget(null)}>{t('cancel')}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
