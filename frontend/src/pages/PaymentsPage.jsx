import { useCallback, useEffect, useState } from 'react';
import { apiRequest, buildQuery } from '../api/client.js';
import { AlertBanner, LoadingState, Modal, PaginationControls, StatusBadge } from '../components/ui.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatPaise, parseRupeesToPaise, todayIsoDate } from '../lib/format.js';

export function PaymentsPage() {
  const { t, statusLabel } = useLanguage();
  const [data, setData] = useState(null);
  const [distributors, setDistributors] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerInvoices, setCustomerInvoices] = useState([]);
  const [selectedDistributorId, setSelectedDistributorId] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [saving, setSaving] = useState(false);

  const [receiptNumber, setReceiptNumber] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIsoDate());
  const [amountRupees, setAmountRupees] = useState('');
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');

  const [reverseTarget, setReverseTarget] = useState(null);
  const [reverseReason, setReverseReason] = useState('');

  const loadCustomers = useCallback(async () => {
    try {
      const [distRes, custRes] = await Promise.all([
        apiRequest('/api/distributors?isActive=true&limit=100'),
        apiRequest('/api/customers?isActive=true&limit=100'),
      ]);
      setDistributors(distRes.items);
      setCustomers(custRes.items);
    } catch {
      // surfaced in table
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest(
        `/api/payments${buildQuery({ distributorId: selectedDistributorId, search, status: statusFilter, page, limit: 20 })}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payments.');
    } finally {
      setLoading(false);
    }
  }, [selectedDistributorId, search, statusFilter, page]);

  useEffect(() => { void loadCustomers(); }, [loadCustomers]);
  useEffect(() => { void load(); }, [load]);

  const filteredCustomers = selectedDistributorId
    ? customers.filter((c) => c.distributorId === selectedDistributorId)
    : customers;

  const handleDistributorPick = (distId) => {
    setSelectedDistributorId(distId);
    setPage(1);
    if (!distId) {
      setCustomerId('');
      return;
    }
    const matching = customers.filter((c) => c.distributorId === distId);
    setCustomerId(matching.length === 1 ? matching[0].id : '');
  };

  useEffect(() => {
    let active = true;
    setInvoiceId('');
    if (!customerId) {
      setCustomerInvoices([]);
      return;
    }
    apiRequest(`/api/invoices${buildQuery({ customerId, status: 'posted', limit: 100 })}`)
      .then((res) => { if (active) setCustomerInvoices(res.items); })
      .catch(() => { if (active) setCustomerInvoices([]); });
    return () => { active = false; };
  }, [customerId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const amountPaise = parseRupeesToPaise(amountRupees);
      if (amountPaise <= 0) throw new Error('Payment amount must be greater than zero.');

      const res = await apiRequest('/api/payments', {
        method: 'POST',
        body: {
          receiptNumber: receiptNumber.trim(),
          customerId,
          invoiceId: invoiceId || null,
          paymentDate,
          amountPaise,
          method,
          reference: reference.trim() || null,
          notes: notes.trim() || null,
        },
      });
      setSuccess(`${res.payment.receiptNumber} (${formatPaise(res.payment.amountPaise)}) | ${t('balance')}: ${formatPaise(res.customerBalancePaise)}`);
      setReceiptNumber('');
      setAmountRupees('');
      setReference('');
      setNotes('');
      setInvoiceId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleReverse = async (e) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest(`/api/payments/${reverseTarget.id}/reverse`, {
        method: 'POST',
        body: { reason: reverseReason.trim() },
      });
      setSuccess(`${reverseTarget.receiptNumber} → ${statusLabel('reversed')} | ${t('balance')}: ${formatPaise(res.customerBalancePaise)}`);
      setReverseTarget(null);
      setReverseReason('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reverse payment.');
    }
  };

  return (
    <>
      {error && <AlertBanner kind="error" message={error} onClose={() => setError(null)} />}
      {success && <AlertBanner kind="success" message={success} onClose={() => setSuccess(null)} />}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('payments.recordTitle')}</h2>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="pay-rcp">{t('payments.receiptLabel')}</label>
              <input id="pay-rcp" value={receiptNumber} onChange={(e) => setReceiptNumber(e.target.value)} placeholder="RCP-001" required />
            </div>
            <div className="field">
              <label htmlFor="pay-dist">{t('distributor')}</label>
              <select id="pay-dist" value={selectedDistributorId} onChange={(e) => handleDistributorPick(e.target.value)}>
                <option value="">{t('allDistributors')}</option>
                {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="pay-cust">{t('customer')} *</label>
              <select id="pay-cust" value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
                <option value="">{t('selectCustomer')}</option>
                {filteredCustomers.map((c) => <option key={c.id} value={c.id}>{c.accountNumber} — {c.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="pay-inv">{t('payments.linkedInvoice')}</label>
              <select id="pay-inv" value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} disabled={!customerId}>
                <option value="">{t('payments.advanceOption')}</option>
                {customerInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.billNumber} — {t('balanceDue')} {formatPaise(inv.duePaise ?? inv.totalPaise)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="pay-date">{t('payments.paymentDate')}</label>
              <input id="pay-date" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="pay-amt">{t('payments.amountLabel')}</label>
              <input id="pay-amt" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} placeholder="500.00" required />
            </div>
            <div className="field">
              <label htmlFor="pay-method">{t('payments.method')}</label>
              <select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="cash">{t('payments.methods.cash')}</option>
                <option value="upi">{t('payments.methods.upi')}</option>
                <option value="bank_transfer">{t('payments.methods.bank_transfer')}</option>
                <option value="cheque">{t('payments.methods.cheque')}</option>
                <option value="other">{t('payments.methods.other')}</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="pay-ref">{t('payments.reference')}</label>
              <input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pay-notes">{t('notes')}</label>
              <input id="pay-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
          <div className="btn-row">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? t('payments.recording') : t('payments.recordBtn')}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('payments.listTitle')}</h2>
          <div className="toolbar">
            <div className="field">
              <label htmlFor="pay-list-dist">{t('distributor')}</label>
              <select id="pay-list-dist" value={selectedDistributorId} onChange={(e) => handleDistributorPick(e.target.value)}>
                <option value="">{t('all')}</option>
                {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="pay-search">{t('search')}</label>
              <input id="pay-search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
            <div className="field">
              <label htmlFor="pay-status-filter">{t('status')}</label>
              <select id="pay-status-filter" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                <option value="">{t('all')}</option>
                <option value="posted">{statusLabel('posted')}</option>
                <option value="reversed">{statusLabel('reversed')}</option>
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
                    <th>{t('receiptNo')}</th>
                    <th>{t('dateLabel')}</th>
                    <th>{t('customer')}</th>
                    <th>{t('billNo')}</th>
                    <th>{t('payments.method')}</th>
                    <th className="num">{t('amount')}</th>
                    <th>{t('status')}</th>
                    <th>{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(!data || data.items.length === 0) ? (
                    <tr><td colSpan={8} className="empty-state">{t('payments.empty')}</td></tr>
                  ) : data.items.map((p) => (
                    <tr key={p.id}>
                      <td className="mono">{p.receiptNumber}</td>
                      <td>{p.paymentDate}</td>
                      <td>{p.customerName}</td>
                      <td className="mono">{p.invoiceBillNumber ?? t('advance')}</td>
                      <td>{t(`payments.methods.${p.method}`)}</td>
                      <td className="num">{formatPaise(p.amountPaise)}</td>
                      <td><StatusBadge status={p.status} /></td>
                      <td>
                        {p.status === 'posted' && (
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => { setReverseTarget(p); setReverseReason(''); }}>
                            {t('payments.reverse')}
                          </button>
                        )}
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

      {reverseTarget && (
        <Modal title={`${t('payments.reverseTitle')} ${reverseTarget.receiptNumber}`} onClose={() => setReverseTarget(null)}>
          <form onSubmit={handleReverse} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <AlertBanner kind="info" message={`${formatPaise(reverseTarget.amountPaise)} — ${t('payments.reverseTitle')}`} />
            <div className="field">
              <label htmlFor="rev-reason">{t('reason')} *</label>
              <input id="rev-reason" value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} required />
            </div>
            <div className="btn-row">
              <button type="submit" className="btn btn-danger">{t('payments.confirmReverse')}</button>
              <button type="button" className="btn" onClick={() => setReverseTarget(null)}>{t('cancel')}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
