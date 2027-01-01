import { useCallback, useEffect, useState } from 'react';
import { apiRequest, buildQuery } from '../api/client.js';
import { AlertBanner, LoadingState, Modal, PaginationControls, StatusBadge } from '../components/ui.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatPaise, paiseToInput, parseRupeesToPaise, todayIsoDate } from '../lib/format.js';

const NEXT_STATUSES = {
  booked: ['confirmed', 'dispatched', 'fulfilled', 'cancelled'],
  confirmed: ['dispatched', 'fulfilled', 'cancelled'],
  dispatched: ['fulfilled', 'cancelled'],
  fulfilled: [],
  cancelled: [],
};

export function OrdersPage() {
  const { t, statusLabel } = useLanguage();
  const [data, setData] = useState(null);
  const [distributors, setDistributors] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedDistributorId, setSelectedDistributorId] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [saving, setSaving] = useState(false);

  const [orderNumber, setOrderNumber] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [orderDate, setOrderDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([{ productId: '', quantity: '1', unitPriceRupees: '' }]);
  const [viewing, setViewing] = useState(null);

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
      // surfaced in table load
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest(
        `/api/orders${buildQuery({ distributorId: selectedDistributorId, search, status: statusFilter, page, limit: 20 })}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load orders.');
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
      return;
    }
    const matching = customers.filter((c) => c.distributorId === distId);
    setCustomerId(matching.length === 1 ? matching[0].id : '');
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
      await apiRequest('/api/orders', {
        method: 'POST',
        body: {
          orderNumber: orderNumber.trim(),
          customerId,
          orderDate,
          notes: notes.trim() || null,
          items,
        },
      });
      setSuccess(`${t('orderNo')} ${orderNumber.trim()}`);
      setOrderNumber('');
      setNotes('');
      setLines([{ productId: '', quantity: '1', unitPriceRupees: '' }]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create order.');
    } finally {
      setSaving(false);
    }
  };

  const handleView = async (id) => {
    setError(null);
    try {
      const res = await apiRequest(`/api/orders/${id}`);
      setViewing(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load order.');
    }
  };

  const handleStatusChange = async (order, nextStatus) => {
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest(`/api/orders/${order.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setSuccess(`${order.orderNumber} → ${statusLabel(nextStatus)}`);
      if (viewing?.id === order.id) setViewing(res.order);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  return (
    <>
      {error && <AlertBanner kind="error" message={error} onClose={() => setError(null)} />}
      {success && <AlertBanner kind="success" message={success} onClose={() => setSuccess(null)} />}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('orders.bookTitle')}</h2>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="ord-num">{t('orders.orderNoLabel')}</label>
              <input id="ord-num" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="ORD-001" required />
            </div>
            <div className="field">
              <label htmlFor="ord-dist">{t('distributor')}</label>
              <select id="ord-dist" value={selectedDistributorId} onChange={(e) => handleDistributorPick(e.target.value)}>
                <option value="">{t('allDistributors')}</option>
                {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ord-cust">{t('customer')} *</label>
              <select id="ord-cust" value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
                <option value="">{t('selectCustomer')}</option>
                {filteredCustomers.map((c) => <option key={c.id} value={c.id}>{c.accountNumber} — {c.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ord-date">{t('orders.orderDate')}</label>
              <input id="ord-date" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="ord-notes">{t('notes')}</label>
              <input id="ord-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>

          <div className="table-wrap">
            <table className="line-items-table">
              <thead>
                <tr>
                  <th style={{ minWidth: 200 }}>{t('product')} *</th>
                  <th style={{ width: 110 }}>{t('qty')} *</th>
                  <th style={{ width: 130 }}>{t('rate')}</th>
                  <th style={{ width: 90 }}>{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={idx}>
                    <td>
                      <select value={line.productId} onChange={(e) => handleProductPick(idx, e.target.value)} required style={{ width: '100%' }}>
                        <option value="">{t('selectProduct')}</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unitName})</option>)}
                      </select>
                    </td>
                    <td>
                      <input type="number" step="0.001" min="0.001" value={line.quantity} onChange={(e) => updateLine(idx, { quantity: e.target.value })} required style={{ width: '100%' }} />
                    </td>
                    <td>
                      <input value={line.unitPriceRupees} onChange={(e) => updateLine(idx, { unitPriceRupees: e.target.value })} style={{ width: '100%' }} />
                    </td>
                    <td>
                      <button type="button" className="btn btn-sm" disabled={lines.length === 1} onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}>
                        {t('remove')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="btn-row">
            <button type="button" className="btn" onClick={() => setLines((prev) => [...prev, { productId: '', quantity: '1', unitPriceRupees: '' }])}>
              {t('billing.addLine')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? t('orders.booking') : t('orders.bookBtn')}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('orders.listTitle')}</h2>
          <div className="toolbar">
            <div className="field">
              <label htmlFor="ord-list-dist">{t('distributor')}</label>
              <select id="ord-list-dist" value={selectedDistributorId} onChange={(e) => handleDistributorPick(e.target.value)}>
                <option value="">{t('all')}</option>
                {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ord-search">{t('search')}</label>
              <input id="ord-search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
            <div className="field">
              <label htmlFor="ord-status-filter">{t('status')}</label>
              <select id="ord-status-filter" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                <option value="">{t('all')}</option>
                <option value="booked">{statusLabel('booked')}</option>
                <option value="confirmed">{statusLabel('confirmed')}</option>
                <option value="dispatched">{statusLabel('dispatched')}</option>
                <option value="fulfilled">{statusLabel('fulfilled')}</option>
                <option value="cancelled">{statusLabel('cancelled')}</option>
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
                    <th>{t('orderNo')}</th>
                    <th>{t('dateLabel')}</th>
                    <th>{t('customer')}</th>
                    <th>{t('status')}</th>
                    <th>{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(!data || data.items.length === 0) ? (
                    <tr><td colSpan={5} className="empty-state">{t('orders.empty')}</td></tr>
                  ) : data.items.map((ord) => (
                    <tr key={ord.id}>
                      <td className="mono">{ord.orderNumber}</td>
                      <td>{ord.orderDate}</td>
                      <td>{ord.customerName} <span className="mono" style={{ color: '#4b5e78' }}>({ord.customerAccountNumber})</span></td>
                      <td><StatusBadge status={ord.status} /></td>
                      <td>
                        <button type="button" className="btn btn-sm" onClick={() => void handleView(ord.id)}>{t('orders.viewUpdate')}</button>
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
        <Modal title={`${t('orderNo')} ${viewing.orderNumber}`} onClose={() => setViewing(null)}>
          <div className="form-grid" style={{ marginBottom: 14 }}>
            <div><strong>{t('customer')}:</strong> {viewing.customerName} ({viewing.customerAccountNumber})</div>
            <div><strong>{t('dateLabel')}:</strong> {viewing.orderDate}</div>
            <div><strong>{t('status')}:</strong> <StatusBadge status={viewing.status} /></div>
            <div><strong>{t('notes')}:</strong> {viewing.notes ?? '—'}</div>
          </div>
          <div className="table-wrap" style={{ marginBottom: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>{t('product')}</th>
                  <th className="num">{t('qty')}</th>
                  <th className="num">{t('rate')}</th>
                  <th className="num">{t('amount')}</th>
                </tr>
              </thead>
              <tbody>
                {(viewing.items ?? []).map((item) => (
                  <tr key={item.id}>
                    <td>{item.productName} ({item.unitName})</td>
                    <td className="num">{item.quantity}</td>
                    <td className="num">{formatPaise(item.unitPricePaise)}</td>
                    <td className="num">{formatPaise(item.lineTotalPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {NEXT_STATUSES[viewing.status].length > 0 && (
            <div className="btn-row">
              <span style={{ fontSize: 12, fontWeight: 700, color: '#22354f' }}>{t('orders.updateStatus')}</span>
              {NEXT_STATUSES[viewing.status].map((next) => (
                <button
                  key={next}
                  type="button"
                  className={`btn btn-sm ${next === 'cancelled' ? 'btn-danger' : 'btn-primary'}`}
                  onClick={() => void handleStatusChange(viewing, next)}
                >
                  {statusLabel(next)}
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
