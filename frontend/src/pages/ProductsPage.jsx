import { useCallback, useEffect, useState } from 'react';
import { apiRequest, buildQuery } from '../api/client.js';
import { AlertBanner, LoadingState, PaginationControls, StatusBadge } from '../components/ui.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatPaise, paiseToInput, parseRupeesToPaise } from '../lib/format.js';

const EMPTY_FORM = {
  sku: '',
  name: '',
  unitName: 'jar',
  category: 'water',
  priceRupees: '0.00',
};

export function ProductsPage() {
  const { t, statusLabel } = useLanguage();
  const [data, setData] = useState(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest(
        `/api/products${buildQuery({ search, category: categoryFilter, isActive: activeFilter, page, limit: 20 })}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, activeFilter, page]);

  useEffect(() => { void load(); }, [load]);

  const handleEdit = (p) => {
    setEditingId(p.id);
    setForm({
      sku: p.sku ?? '',
      name: p.name,
      unitName: p.unitName,
      category: p.category ?? 'water',
      priceRupees: paiseToInput(p.defaultPricePaise),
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
      const defaultPricePaise = parseRupeesToPaise(form.priceRupees);
      const payload = {
        sku: form.sku.trim() || null,
        name: form.name.trim(),
        unitName: form.unitName.trim(),
        category: form.category,
        defaultPricePaise,
      };
      if (editingId) {
        await apiRequest(`/api/products/${editingId}`, { method: 'PATCH', body: payload });
        setSuccess(t('products.saveBtn'));
      } else {
        await apiRequest('/api/products', { method: 'POST', body: payload });
        setSuccess(t('products.createBtn'));
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (p) => {
    setError(null);
    try {
      await apiRequest(`/api/products/${p.id}/status`, { method: 'PATCH', body: { isActive: !p.isActive } });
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
          <h2 className="card-title">{editingId ? t('products.editTitle') : t('products.addTitle')}</h2>
          {editingId && <button type="button" className="btn btn-sm" onClick={resetForm}>{t('cancelEdit')}</button>}
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="prod-sku">{t('products.sku')}</label>
              <input id="prod-sku" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="JAR-20L" />
            </div>
            <div className="field">
              <label htmlFor="prod-name">{t('products.name')}</label>
              <input id="prod-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor="prod-cat">{t('products.category')} *</label>
              <select id="prod-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="water">{statusLabel('water')}</option>
                <option value="milk">{statusLabel('milk')}</option>
                <option value="other">{statusLabel('other')}</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="prod-unit">{t('products.unitLabel')}</label>
              <input id="prod-unit" value={form.unitName} onChange={(e) => setForm({ ...form, unitName: e.target.value })} placeholder={t('products.unitPlaceholder')} required />
            </div>
            <div className="field">
              <label htmlFor="prod-price">{t('products.defaultPrice')}</label>
              <input id="prod-price" value={form.priceRupees} onChange={(e) => setForm({ ...form, priceRupees: e.target.value })} required />
            </div>
          </div>
          <div className="btn-row">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? t('saving') : editingId ? t('products.saveBtn') : t('products.createBtn')}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('products.listTitle')}</h2>
          <div className="toolbar">
            <div className="field">
              <label htmlFor="prod-search">{t('search')}</label>
              <input id="prod-search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
            <div className="field">
              <label htmlFor="prod-cat-filter">{t('products.category')}</label>
              <select id="prod-cat-filter" value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}>
                <option value="">{t('all')}</option>
                <option value="water">{statusLabel('water')}</option>
                <option value="milk">{statusLabel('milk')}</option>
                <option value="other">{statusLabel('other')}</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="prod-status">{t('status')}</label>
              <select id="prod-status" value={activeFilter} onChange={(e) => { setActiveFilter(e.target.value); setPage(1); }}>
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
                    <th>{t('products.sku')}</th>
                    <th>{t('name')}</th>
                    <th>{t('products.category')}</th>
                    <th>{t('unit')}</th>
                    <th className="num">{t('products.defaultPriceCol')}</th>
                    <th>{t('status')}</th>
                    <th>{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(!data || data.items.length === 0) ? (
                    <tr><td colSpan={7} className="empty-state">{t('products.empty')}</td></tr>
                  ) : data.items.map((p) => (
                    <tr key={p.id}>
                      <td className="mono">{p.sku ?? '—'}</td>
                      <td><strong>{p.name}</strong></td>
                      <td><StatusBadge status={p.category ?? 'water'} /></td>
                      <td>{p.unitName}</td>
                      <td className="num">{formatPaise(p.defaultPricePaise)}</td>
                      <td><StatusBadge status={p.isActive ? 'active' : 'inactive'} /></td>
                      <td>
                        <div className="btn-row">
                          <button type="button" className="btn btn-sm" onClick={() => handleEdit(p)}>{t('edit')}</button>
                          <button type="button" className="btn btn-sm" onClick={() => void handleToggleStatus(p)}>
                            {p.isActive ? t('deactivate') : t('reactivate')}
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
