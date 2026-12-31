import { useCallback, useEffect, useState } from 'react';
import { apiRequest, buildQuery } from '../api/client.js';
import { AlertBanner, LoadingState, PaginationControls, StatusBadge } from '../components/ui.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';

const EMPTY_FORM = {
  accountNumber: '',
  name: '',
  fromArea: '',
  toArea: '',
  vanNumber: '',
  contactPhone: '',
};

export function DistributorsPage() {
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (overrideSearch) => {
    setLoading(true);
    setError(null);
    try {
      const q = overrideSearch !== undefined ? overrideSearch : search;
      const res = await apiRequest(
        `/api/distributors${buildQuery({ search: q, isActive: activeFilter, page, limit: 20 })}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load distributors.');
    } finally {
      setLoading(false);
    }
  }, [search, activeFilter, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSearchByAccount = () => {
    const q = form.accountNumber.trim();
    setSearch(q);
    setPage(1);
    void load(q);
  };

  const handleEdit = (d) => {
    setEditingId(d.id);
    setForm({
      accountNumber: d.accountNumber ?? '',
      name: d.name,
      fromArea: d.fromArea ?? '',
      toArea: d.toArea ?? '',
      vanNumber: d.vanNumber ?? '',
      contactPhone: d.contactPhone ?? '',
    });
    setError(null);
    setSuccess(null);
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        accountNumber: form.accountNumber.trim() || null,
        name: form.name.trim(),
        fromArea: form.fromArea.trim() || null,
        toArea: form.toArea.trim() || null,
        vanNumber: form.vanNumber.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
      };
      if (editingId) {
        await apiRequest(`/api/distributors/${editingId}`, { method: 'PATCH', body: payload });
        setSuccess(t('save'));
      } else {
        await apiRequest('/api/distributors', { method: 'POST', body: payload });
        setSuccess(t('distributors.addBtn'));
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save distributor.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (d) => {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/distributors/${d.id}/status`, {
        method: 'PATCH',
        body: { isActive: !d.isActive },
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change status.');
    }
  };

  return (
    <>
      {error && <AlertBanner kind="error" message={error} onClose={() => setError(null)} />}
      {success && <AlertBanner kind="success" message={success} onClose={() => setSuccess(null)} />}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('distributors.title')}</h2>
          {editingId && <button type="button" className="btn btn-sm" onClick={resetForm}>{t('cancelEdit')}</button>}
        </div>

        <div className="card-body">
          <div className="section-heading">
            <span aria-hidden="true">✎</span>
            <span>{editingId ? t('distributors.editTitle') : t('distributors.addNew')}</span>
          </div>

          <form onSubmit={handleSubmit} className="classic-form">
            <div className="classic-row">
              <label htmlFor="dist-account">{t('accountNo')} :</label>
              <input id="dist-account" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} placeholder="001" />
            </div>

            <div className="classic-actions">
              <button type="button" className="btn btn-primary" onClick={handleSearchByAccount}>{t('search')}</button>
            </div>

            <div className="classic-row">
              <label htmlFor="dist-name">{t('distributors.nameLabel')}</label>
              <input id="dist-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('name')} required />
            </div>

            <div className="classic-row">
              <label htmlFor="dist-from">{t('distributors.fromArea')}</label>
              <input id="dist-from" value={form.fromArea} onChange={(e) => setForm({ ...form, fromArea: e.target.value })} />
            </div>

            <div className="classic-row">
              <label htmlFor="dist-to">{t('distributors.toArea')}</label>
              <input id="dist-to" value={form.toArea} onChange={(e) => setForm({ ...form, toArea: e.target.value })} />
            </div>

            <div className="classic-row">
              <label htmlFor="dist-van">{t('distributors.vanNo')}</label>
              <input id="dist-van" value={form.vanNumber} onChange={(e) => setForm({ ...form, vanNumber: e.target.value })} />
            </div>

            <div className="classic-row">
              <label htmlFor="dist-phone">{t('distributors.contactPhone')}</label>
              <input id="dist-phone" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
            </div>

            <div className="classic-actions" style={{ marginTop: 12 }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? t('saving') : editingId ? t('distributors.updateBtn') : t('distributors.addBtn')}
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('distributors.listTitle')}</h2>
          <div className="toolbar">
            <div className="field">
              <label htmlFor="dist-search">{t('search')}</label>
              <input id="dist-search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
            <div className="field">
              <label htmlFor="dist-status">{t('status')}</label>
              <select id="dist-status" value={activeFilter} onChange={(e) => { setActiveFilter(e.target.value); setPage(1); }}>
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
                    <th>{t('distributors.fromArea')}</th>
                    <th>{t('distributors.toArea')}</th>
                    <th>{t('distributors.vanNo')}</th>
                    <th>{t('phone')}</th>
                    <th>{t('status')}</th>
                    <th>{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(!data || data.items.length === 0) ? (
                    <tr><td colSpan={8} className="empty-state">{t('distributors.empty')}</td></tr>
                  ) : data.items.map((d) => (
                    <tr key={d.id}>
                      <td className="mono">{d.accountNumber ?? '—'}</td>
                      <td><strong>{d.name}</strong></td>
                      <td>{d.fromArea ?? '—'}</td>
                      <td>{d.toArea ?? '—'}</td>
                      <td className="mono">{d.vanNumber ?? '—'}</td>
                      <td className="mono">{d.contactPhone ?? '—'}</td>
                      <td><StatusBadge status={d.isActive ? 'active' : 'inactive'} /></td>
                      <td>
                        <div className="btn-row">
                          <button type="button" className="btn btn-sm" onClick={() => handleEdit(d)}>{t('edit')}</button>
                          <button type="button" className="btn btn-sm" onClick={() => void handleToggleStatus(d)}>
                            {d.isActive ? t('deactivate') : t('reactivate')}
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
    </>
  );
}
