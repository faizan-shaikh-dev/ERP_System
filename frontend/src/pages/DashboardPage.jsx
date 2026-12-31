import { useEffect, useState } from 'react';
import { apiRequest, buildQuery } from '../api/client.js';
import { AlertBanner, LoadingState, StatusBadge } from '../components/ui.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatPaise, todayIsoDate } from '../lib/format.js';

export function DashboardPage({ onNavigate }) {
  const { t } = useLanguage();
  const [balances, setBalances] = useState(null);
  const [orders, setOrders] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [deliverySummary, setDeliverySummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    const today = todayIsoDate();
    async function load() {
      try {
        const [balRes, ordRes, invRes, delRes] = await Promise.all([
          apiRequest(`/api/reports/balances${buildQuery({ page: 1, limit: 1 })}`),
          apiRequest(`/api/orders${buildQuery({ page: 1, limit: 5 })}`),
          apiRequest(`/api/invoices${buildQuery({ page: 1, limit: 5 })}`),
          apiRequest(`/api/reports/delivery-sheet${buildQuery({ deliveryDate: today })}`),
        ]);
        if (!active) return;
        setBalances(balRes.summary);
        setOrders(ordRes.items);
        setInvoices(invRes.items);
        setDeliverySummary(delRes.summary);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  if (loading) return <LoadingState label={t('dashboard.loading')} />;

  return (
    <>
      {error && <AlertBanner kind="error" message={error} />}

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">{t('dashboard.totalReceivable')}</div>
          <div className="stat-value">{formatPaise(balances?.totalReceivablePaise ?? 0)}</div>
          <div className="stat-sub">{t('dashboard.fromLedger')}</div>
        </div>
        <div className="stat-card" style={{ borderLeftColor: '#146335' }}>
          <div className="stat-label">{t('dashboard.customerAdvances')}</div>
          <div className="stat-value">{formatPaise(balances?.totalAdvancePaise ?? 0)}</div>
          <div className="stat-sub">{t('dashboard.unallocatedCredits')}</div>
        </div>
        <div className="stat-card" style={{ borderLeftColor: '#0f3f80' }}>
          <div className="stat-label">{t('dashboard.netBalance')}</div>
          <div className="stat-value">{formatPaise(balances?.netBalancePaise ?? 0)}</div>
          <div className="stat-sub">{t('dashboard.receivableMinusAdvances')}</div>
        </div>
        <div className="stat-card" style={{ borderLeftColor: '#8c5200' }}>
          <div className="stat-label">{t('dashboard.todaysDeliveries')}</div>
          <div className="stat-value">{deliverySummary?.totalStops ?? 0} {t('dashboard.stops')}</div>
          <div className="stat-sub">
            {deliverySummary?.totalDeliveredQuantity ?? 0} {t('dashboard.waterOut')} · {deliverySummary?.totalMilkQuantity ?? 0} {t('dashboard.milkOut')} · {deliverySummary?.totalEmptyCansReturned ?? 0} {t('dashboard.emptyIn')}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('dashboard.quickActions')}</h2>
        </div>
        <div className="btn-row">
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('invoices')}>{t('dashboard.createInvoice')}</button>
          <button type="button" className="btn" onClick={() => onNavigate('payments')}>{t('dashboard.recordPayment')}</button>
          <button type="button" className="btn" onClick={() => onNavigate('orders')}>{t('dashboard.bookOrder')}</button>
          <button type="button" className="btn" onClick={() => onNavigate('deliveries')}>{t('nav.deliveries')}</button>
          <button type="button" className="btn" onClick={() => onNavigate('balances')}>{t('nav.balances')}</button>
          <button type="button" className="btn" onClick={() => onNavigate('statement')}>{t('nav.statement')}</button>
        </div>
      </div>

      <div className="two-col-grid">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">{t('dashboard.recentInvoices')}</h2>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('invoices')}>{t('dashboard.viewAll')}</button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('billNo')}</th>
                  <th>{t('customer')}</th>
                  <th>{t('dateLabel')}</th>
                  <th>{t('status')}</th>
                  <th className="num">{t('total')}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.length === 0 ? (
                  <tr><td colSpan={5} className="empty-state">{t('dashboard.noInvoices')}</td></tr>
                ) : invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="mono">{inv.billNumber}</td>
                    <td>{inv.customerName}</td>
                    <td>{inv.invoiceDate}</td>
                    <td><StatusBadge status={inv.status} /></td>
                    <td className="num">{formatPaise(inv.totalPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">{t('dashboard.recentOrders')}</h2>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('orders')}>{t('dashboard.viewAll')}</button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('orderNo')}</th>
                  <th>{t('customer')}</th>
                  <th>{t('dateLabel')}</th>
                  <th>{t('status')}</th>
                </tr>
              </thead>
              <tbody>
                {orders.length === 0 ? (
                  <tr><td colSpan={4} className="empty-state">{t('dashboard.noOrders')}</td></tr>
                ) : orders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="mono">{ord.orderNumber}</td>
                    <td>{ord.customerName}</td>
                    <td>{ord.orderDate}</td>
                    <td><StatusBadge status={ord.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
