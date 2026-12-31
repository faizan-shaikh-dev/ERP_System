import { useCallback, useEffect, useState } from 'react';
import { apiRequest, buildQuery } from '../api/client.js';
import { AlertBanner, LoadingState, Modal, PaginationControls, StatusBadge } from '../components/ui.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatPaise } from '../lib/format.js';

const EMPTY_FORM = {
  distributorId: '',
  accountNumber: '',
  legacyId: '',
  name: '',
  address: '',
  area: '',
  contactPhone: '',
};

export function CustomersPage() {
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [distributors, setDistributors] = useState([]);
  const [search, setSearch] = useState('');
  const [distributorFilter, setDistributorFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [editing, setEditing] = useState(null);
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadDistributors = useCallback(async () => {
    try {
      const res = await apiRequest('/api/distributors?limit=100');
      setDistributors(res.items);
    } catch {
      // handled on main table
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest(
        `/api/customers${buildQuery({ search, distributorId: distributorFilter, isActive: activeFilter, page, limit: 20 })}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, [search, distributorFilter, activeFilter, page]);

  useEffect(() => { void loadDistributors(); }, [loadDistributors]);
  useEffect(() => { void load(); }, [load]);

  const handleEdit = (c) => {
    setEditing(c);
    setForm({
      distributorId: c.distributorId ?? '',
      accountNumber: c.accountNumber,
      legacyId: c.legacyId ?? '',
      name: c.name,
      address: c.address ?? '',
      area: c.area ?? '',
      contactPhone: c.contactPhone ?? '',
    });
    setError(null);
    setSuccess(null);
  };

  const resetForm = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        accountNumber: form.accountNumber.trim(),
        legacyId: form.legacyId.trim() || null,
        name: form.name.trim(),
        address: form.address.trim() || null,
        area: form.area.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
      };
      if (!editing || editing.distributorId === null) {
        payload.distributorId = form.distributorId || null;
      }

      if (editing) {
        await apiRequest(`/api/customers/${editing.id}`, { method: 'PATCH', body: payload });
        setSuccess(t('customers.saveBtn'));
      } else {
        await apiRequest('/api/customers', { method: 'POST', body: payload });
        setSuccess(t('customers.createBtn'));
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (c) => {
    setError(null);
    try {
      await apiRequest(`/api/customers/${c.id}/status`, { method: 'PATCH', body: { isActive: !c.isActive } });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change status.');
    }
  };

  const handleViewDetail = async (id) => {
    setError(null);
    try {
      const res = await apiRequest(`/api/customers/${id}`);
      setDetail(res.customer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load customer details.');
    }
  };

  const distributorLocked = Boolean(editing && editing.distributorId !== null);

  return (
    <>
      {error && <AlertBanner kind="error" message={error} onClose={() => setError(null)} />}
      {success && <AlertBanner kind="success" message={success} onClose={() => setSuccess(null)} />}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{editing ? t('customers.editTitle') : t('customers.addTitle')}</h2>
          {editing && <button type="button" className="btn btn-sm" onClick={resetForm}>{t('cancelEdit')}</button>}
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="cust-acc">{t('accountNo')} *</label>
              <input id="cust-acc" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} placeholder={t('customers.accountPlaceholder')} required />
            </div>
            <div className="field">
              <label htmlFor="cust-name">{t('customers.nameLabel')}</label>
              <input id="cust-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor="cust-dist">{t('distributor')}</label>
              <select id="cust-dist" value={form.distributorId} onChange={(e) => setForm({ ...form, distributorId: e.target.value })} disabled={distributorLocked}>
                <option value="">{t('unassigned')}</option>
                {distributors.filter((d) => d.isActive || d.id === form.distributorId).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              {distributorLocked && <span className="field-hint">{t('customers.fixedHint')}</span>}
            </div>
            <div className="field">
              <label htmlFor="cust-phone">{t('phone')}</label>
              <input id="cust-phone" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="cust-area">{t('area')}</label>
              <input id="cust-area" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="cust-legacy">{t('customers.legacyId')}</label>
              <input id="cust-legacy" value={form.legacyId} onChange={(e) => setForm({ ...form, legacyId: e.target.value })} />
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="cust-addr">{t('address')}</label>
              <input id="cust-addr" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
          </div>
          <div className="btn-row">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? t('saving') : editing ? t('customers.saveBtn') : t('customers.createBtn')}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('customers.listTitle')}</h2>
          <div className="toolbar">
            <div className="field">
              <label htmlFor="cust-search">{t('search')}</label>
              <input id="cust-search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
            <div className="field">
              <label htmlFor="cust-dist-filter">{t('distributor')}</label>
              <select id="cust-dist-filter" value={distributorFilter} onChange={(e) => { setDistributorFilter(e.target.value); setPage(1); }}>
                <option value="">{t('allDistributors')}</option>
                {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="cust-status-filter">{t('status')}</label>
              <select id="cust-status-filter" value={activeFilter} onChange={(e) => { setActiveFilter(e.target.value); setPage(1); }}>
                <option value="">{t('all')}</option>
                <option value="true">{t('active')}</option>
                <option value="false">{t('inactive')}</option>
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
                    <th>{t('accountNo')}</th>
                    <th>{t('name')}</th>
                    <th>{t('distributor')}</th>
                    <th>{t('area')}</th>
                    <th>{t('phone')}</th>
                    <th>{t('status')}</th>
                    <th>{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(!data || data.items.length === 0) ? (
                    <tr><td colSpan={7} className="empty-state">{t('customers.empty')}</td></tr>
                  ) : data.items.map((c) => (
                    <tr key={c.id}>
                      <td className="mono">{c.accountNumber}</td>
                      <td><strong>{c.name}</strong></td>
                      <td>{c.distributorName ?? '—'}</td>
                      <td>{c.area ?? '—'}</td>
                      <td className="mono">{c.contactPhone ?? '—'}</td>
                      <td><StatusBadge status={c.isActive ? 'active' : 'inactive'} /></td>
                      <td>
                        <div className="btn-row">
                          <button type="button" className="btn btn-sm" onClick={() => void handleViewDetail(c.id)}>{t('balance')}</button>
                          <button type="button" className="btn btn-sm" onClick={() => handleEdit(c)}>{t('edit')}</button>
                          <button type="button" className="btn btn-sm" onClick={() => void handleToggleStatus(c)}>
                            {c.isActive ? t('deactivate') : t('reactivate')}
                          </button>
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

      {detail && (
        <Modal title={`${t('customer')}: ${detail.name}`} onClose={() => setDetail(null)}>
          <div className="stats-grid" style={{ marginBottom: 16 }}>
            <div className="stat-card">
              <div className="stat-label">{t('customers.ledgerBalance')}</div>
              <div className="stat-value">{formatPaise(detail.balancePaise ?? 0)}</div>
              <div className="stat-sub">
                {(detail.balancePaise ?? 0) < 0 ? t('customers.advanceCredit') : (detail.balancePaise ?? 0) > 0 ? t('customers.amountReceivable') : t('customers.settled')}
              </div>
            </div>
          </div>
          <div className="form-grid">
            <div><strong>{t('accountNo')}:</strong> <span className="mono">{detail.accountNumber}</span></div>
            <div><strong>{t('distributor')}:</strong> {detail.distributorName ?? t('unassigned')}</div>
            <div><strong>{t('customers.legacyId')}:</strong> {detail.legacyId ?? '—'}</div>
            <div><strong>{t('phone')}:</strong> {detail.contactPhone ?? '—'}</div>
            <div><strong>{t('area')}:</strong> {detail.area ?? '—'}</div>
            <div><strong>{t('address')}:</strong> {detail.address ?? '—'}</div>
          </div>
        </Modal>
      )}
    </>
  );
}
