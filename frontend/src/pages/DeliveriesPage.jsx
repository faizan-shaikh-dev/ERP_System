import { useCallback, useEffect, useState } from 'react';
import { apiRequest, buildQuery } from '../api/client.js';
import { AlertBanner, LoadingState, Modal, PaginationControls, StatusBadge } from '../components/ui.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatPaise, paiseToInput, parseRupeesToPaise, todayIsoDate } from '../lib/format.js';

export function DeliveriesPage() {
  const { t, statusLabel } = useLanguage();
  const [tab, setTab] = useState('sheet');
  const [runsData, setRunsData] = useState(null);
  const [distributors, setDistributors] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const [runNumber, setRunNumber] = useState('');
  const [distributorId, setDistributorId] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [stops, setStops] = useState([{ customerId: '', deliveredQuantity: '0', milkQuantity: '0', emptyCansReturned: '0', cashRupees: '0', status: 'pending' }]);
  const [saving, setSaving] = useState(false);

  const [viewing, setViewing] = useState(null);

  const [sheetDate, setSheetDate] = useState(todayIsoDate());
  const [sheetDistId, setSheetDistId] = useState('');
  const [sheet, setSheet] = useState(null);
  const [sheetLoading, setSheetLoading] = useState(false);

  const loadRefs = useCallback(async () => {
    try {
      const [dRes, cRes] = await Promise.all([
        apiRequest('/api/distributors?isActive=true&limit=100'),
        apiRequest('/api/customers?isActive=true&limit=100'),
      ]);
      setDistributors(dRes.items);
      setCustomers(cRes.items);
    } catch {
      // handled in table
    }
  }, []);

  const loadRuns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest(`/api/deliveries${buildQuery({ distributorId: sheetDistId, page, limit: 20 })}`);
      setRunsData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load delivery runs.');
    } finally {
      setLoading(false);
    }
  }, [sheetDistId, page]);

  const loadSheet = useCallback(async () => {
    setSheetLoading(true);
    setError(null);
    try {
      const res = await apiRequest(
        `/api/reports/delivery-sheet${buildQuery({ deliveryDate: sheetDate, distributorId: sheetDistId })}`,
      );
      setSheet(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load delivery list.');
    } finally {
      setSheetLoading(false);
    }
  }, [sheetDate, sheetDistId]);

  useEffect(() => { void loadRefs(); }, [loadRefs]);
  useEffect(() => { void loadRuns(); }, [loadRuns]);
  useEffect(() => { if (tab === 'sheet') void loadSheet(); }, [tab, loadSheet]);

  const eligibleCustomers = distributorId
    ? customers.filter((c) => c.distributorId === null || c.distributorId === distributorId)
    : customers;

  const handleRunDistributorPick = (distId) => {
    setDistributorId(distId);
    setSheetDistId(distId);
    setPage(1);
    if (!distId) {
      setStops([{ customerId: '', deliveredQuantity: '0', milkQuantity: '0', emptyCansReturned: '0', cashRupees: '0', status: 'pending' }]);
      return;
    }
    const matching = customers.filter((c) => c.distributorId === distId);
    if (matching.length > 0) {
      setStops(matching.map((c) => ({
        customerId: c.id,
        deliveredQuantity: '0',
        milkQuantity: '0',
        emptyCansReturned: '0',
        cashRupees: '0',
        status: 'pending',
      })));
    } else {
      setStops([{ customerId: '', deliveredQuantity: '0', milkQuantity: '0', emptyCansReturned: '0', cashRupees: '0', status: 'pending' }]);
    }
  };

  const handleCreateRun = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const formattedStops = stops
        .filter((s) => s.customerId)
        .map((s, idx) => ({
          customerId: s.customerId,
          stopNumber: idx + 1,
          deliveredQuantity: Number(s.deliveredQuantity) || 0,
          milkQuantity: Number(s.milkQuantity) || 0,
          emptyCansReturned: Number(s.emptyCansReturned) || 0,
          cashCollectedPaise: parseRupeesToPaise(s.cashRupees || '0'),
          status: s.status,
        }));

      await apiRequest('/api/deliveries', {
        method: 'POST',
        body: {
          runNumber: runNumber.trim(),
          distributorId,
          deliveryDate,
          notes: notes.trim() || null,
          stops: formattedStops,
        },
      });
      setSuccess(`${t('runNo')} ${runNumber.trim()}`);
      setRunNumber('');
      setNotes('');
      setStops([{ customerId: '', deliveredQuantity: '0', milkQuantity: '0', emptyCansReturned: '0', cashRupees: '0', status: 'pending' }]);
      await loadRuns();
      if (deliveryDate === sheetDate) await loadSheet();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create delivery run.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenRun = async (id) => {
    setError(null);
    try {
      const res = await apiRequest(`/api/deliveries/${id}`);
      setViewing(res.deliveryRun);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load run.');
    }
  };

  const handleRunStatus = async (run, status) => {
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest(`/api/deliveries/${run.id}/status`, { method: 'PATCH', body: { status } });
      setViewing(res.deliveryRun);
      setSuccess(`${run.runNumber} → ${statusLabel(status)}`);
      await loadRuns();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update run status.');
    }
  };

  const handleUpdateStop = async (runId, stop, patch) => {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/deliveries/${runId}/stops/${stop.id}`, { method: 'PATCH', body: patch });
      const res = await apiRequest(`/api/deliveries/${runId}`);
      setViewing(res.deliveryRun);
      setSuccess(`#${stop.stopNumber} ${t('save')}`);
      await loadSheet();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stop.');
    }
  };

  const sheetRows = [];
  for (const run of sheet?.runs ?? []) {
    for (const st of run.stops) {
      sheetRows.push({ runNumber: run.runNumber, distributorName: run.distributorName, ...st });
    }
  }

  return (
    <>
      {error && <AlertBanner kind="error" message={error} onClose={() => setError(null)} />}
      {success && <AlertBanner kind="success" message={success} onClose={() => setSuccess(null)} />}

      <div className="tabs no-print">
        <button type="button" className={`tab-btn ${tab === 'sheet' ? 'active' : ''}`} onClick={() => setTab('sheet')}>
          {t('deliveries.sheetTab')}
        </button>
        <button type="button" className={`tab-btn ${tab === 'runs' ? 'active' : ''}`} onClick={() => setTab('runs')}>
          {t('deliveries.runsTab')}
        </button>
      </div>

      {tab === 'sheet' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="classic-sheet-wrap">
            <div className="classic-sheet-title">{t('brandTitle')}</div>

            <div className="classic-sheet-bar">
              <strong>{t('deliveries.sheetHeading')}</strong>
              <div className="sheet-filter-group">
                <label htmlFor="sheet-date">{t('dateLabel')} :</label>
                <input id="sheet-date" type="date" value={sheetDate} onChange={(e) => setSheetDate(e.target.value)} />
              </div>
              <div className="sheet-filter-group">
                <label htmlFor="sheet-dist">{t('distributor')} :</label>
                <select id="sheet-dist" value={sheetDistId} onChange={(e) => setSheetDistId(e.target.value)}>
                  <option value="">{t('allDistributors')}</option>
                  {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
            </div>

            {sheetLoading ? (
              <LoadingState />
            ) : sheetRows.length === 0 ? (
              <div className="empty-state">{t('deliveries.noStopsForDate')} {sheetDate}</div>
            ) : (
              <div className="table-wrap" style={{ margin: 0 }}>
                <table className="classic-sheet-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>{t('accountNo')}</th>
                      <th>{t('name')}</th>
                      <th>{t('address')}</th>
                      <th>{t('phone')}</th>
                      <th className="num">{t('balance')}</th>
                      <th className="num">{t('advance')}</th>
                      <th className="num">{t('deliveries.waterCol')}</th>
                      <th className="num">{t('deliveries.milkCol')}</th>
                      <th className="num">{t('deliveries.emptyCan')}</th>
                      <th className="num">{t('deliveries.cashCol')}</th>
                      <th>{t('deliveries.signatory')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sheetRows.map((st) => {
                      const receivable = st.customerBalancePaise > 0 ? st.customerBalancePaise : 0;
                      const advance = st.customerBalancePaise < 0 ? -st.customerBalancePaise : 0;
                      return (
                        <tr key={st.id}>
                          <td className="mono">{st.stopNumber}</td>
                          <td className="mono">{st.customerAccountNumber}</td>
                          <td><strong>{st.customerNameSnapshot}</strong></td>
                          <td>{st.addressSnapshot ?? ''}</td>
                          <td className="mono">{st.contactSnapshot ?? ''}</td>
                          <td className="num">{formatPaise(receivable)}</td>
                          <td className="num">{advance > 0 ? formatPaise(advance) : '0.00'}</td>
                          <td className="num">{st.deliveredQuantity || ''}</td>
                          <td className="num">{st.milkQuantity || ''}</td>
                          <td className="num">{st.emptyCansReturned || ''}</td>
                          <td className="num">{st.cashCollectedPaise > 0 ? formatPaise(st.cashCollectedPaise) : ''}</td>
                          <td><div className="sig-box" /></td>
                        </tr>
                      );
                    })}
                    <tr style={{ fontWeight: 700, background: '#e9eff8' }}>
                      <td colSpan={7} style={{ textAlign: 'right' }}>{t('deliveries.totalsLabel')} ({sheet?.summary.totalStops ?? 0}):</td>
                      <td className="num">{sheet?.summary.totalDeliveredQuantity ?? 0}</td>
                      <td className="num">{sheet?.summary.totalMilkQuantity ?? 0}</td>
                      <td className="num">{sheet?.summary.totalEmptyCansReturned ?? 0}</td>
                      <td className="num">{formatPaise(sheet?.summary.totalCashCollectedPaise ?? 0)}</td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="classic-actions no-print">
            <button type="button" className="btn btn-primary" onClick={() => window.print()}>
              {t('printReport')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">{t('deliveries.planTitle')}</h2>
            </div>
            <div className="card-body">
              <form onSubmit={handleCreateRun} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="run-num">{t('deliveries.runNumber')}</label>
                    <input id="run-num" value={runNumber} onChange={(e) => setRunNumber(e.target.value)} placeholder="RUN-001" required />
                  </div>
                  <div className="field">
                    <label htmlFor="run-dist">{t('distributor')} *</label>
                    <select id="run-dist" value={distributorId} onChange={(e) => handleRunDistributorPick(e.target.value)} required>
                      <option value="">{t('selectDistributor')}</option>
                      {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}{d.vanNumber ? ` (${d.vanNumber})` : ''}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="run-date">{t('deliveries.deliveryDate')}</label>
                    <input id="run-date" type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="run-notes">{t('notes')}</label>
                    <input id="run-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
                  </div>
                </div>

                <div className="table-wrap">
                  <table className="line-items-table">
                    <thead>
                      <tr>
                        <th style={{ width: 55 }}>#</th>
                        <th style={{ minWidth: 190 }}>{t('customer')}</th>
                        <th style={{ width: 95 }}>{t('deliveries.waterFull')}</th>
                        <th style={{ width: 95 }}>{t('deliveries.milkQty')}</th>
                        <th style={{ width: 95 }}>{t('deliveries.emptyCan')}</th>
                        <th style={{ width: 105 }}>{t('deliveries.cashCol')} (₹)</th>
                        <th style={{ width: 115 }}>{t('status')}</th>
                        <th style={{ width: 90 }}>{t('actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stops.map((s, idx) => (
                        <tr key={idx}>
                          <td>{idx + 1}</td>
                          <td>
                            <select value={s.customerId} onChange={(e) => setStops((prev) => prev.map((row, i) => (i === idx ? { ...row, customerId: e.target.value } : row)))} required style={{ width: '100%' }}>
                              <option value="">{t('selectCustomer')}</option>
                              {eligibleCustomers.map((c) => <option key={c.id} value={c.id}>{c.accountNumber} — {c.name}</option>)}
                            </select>
                          </td>
                          <td><input type="number" min="0" step="0.001" value={s.deliveredQuantity} onChange={(e) => setStops((prev) => prev.map((row, i) => (i === idx ? { ...row, deliveredQuantity: e.target.value } : row)))} style={{ width: '100%' }} /></td>
                          <td><input type="number" min="0" step="0.001" value={s.milkQuantity} onChange={(e) => setStops((prev) => prev.map((row, i) => (i === idx ? { ...row, milkQuantity: e.target.value } : row)))} style={{ width: '100%' }} /></td>
                          <td><input type="number" min="0" step="0.001" value={s.emptyCansReturned} onChange={(e) => setStops((prev) => prev.map((row, i) => (i === idx ? { ...row, emptyCansReturned: e.target.value } : row)))} style={{ width: '100%' }} /></td>
                          <td><input value={s.cashRupees} onChange={(e) => setStops((prev) => prev.map((row, i) => (i === idx ? { ...row, cashRupees: e.target.value } : row)))} style={{ width: '100%' }} /></td>
                          <td>
                            <select value={s.status} onChange={(e) => setStops((prev) => prev.map((row, i) => (i === idx ? { ...row, status: e.target.value } : row)))} style={{ width: '100%' }}>
                              <option value="pending">{statusLabel('pending')}</option>
                              <option value="delivered">{statusLabel('delivered')}</option>
                              <option value="partial">{statusLabel('partial')}</option>
                              <option value="skipped">{statusLabel('skipped')}</option>
                            </select>
                          </td>
                          <td>
                            <button type="button" className="btn btn-sm" disabled={stops.length === 1} onClick={() => setStops((prev) => prev.filter((_, i) => i !== idx))}>{t('remove')}</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="btn-row">
                  <button type="button" className="btn" onClick={() => setStops((prev) => [...prev, { customerId: '', deliveredQuantity: '0', milkQuantity: '0', emptyCansReturned: '0', cashRupees: '0', status: 'pending' }])}>{t('deliveries.addStop')}</button>
                  <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? t('saving') : t('deliveries.createRun')}</button>
                </div>
                <span className="field-hint">{t('deliveries.cashNote')}</span>
              </form>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">{t('deliveries.recentRuns')}</h2>
              <div className="toolbar">
                <div className="field">
                  <label htmlFor="run-filter-dist">{t('distributor')}</label>
                  <select id="run-filter-dist" value={sheetDistId} onChange={(e) => { setSheetDistId(e.target.value); setPage(1); }}>
                    <option value="">{t('all')}</option>
                    {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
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
                        <th>{t('runNo')}</th>
                        <th>{t('dateLabel')}</th>
                        <th>{t('distributor')}</th>
                        <th>{t('deliveries.vanSnapshot')}</th>
                        <th className="num">{t('deliveries.stopsCount')}</th>
                        <th>{t('status')}</th>
                        <th>{t('actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(!runsData || runsData.items.length === 0) ? (
                        <tr><td colSpan={7} className="empty-state">{t('deliveries.noRuns')}</td></tr>
                      ) : runsData.items.map((r) => (
                        <tr key={r.id}>
                          <td className="mono">{r.runNumber}</td>
                          <td>{r.deliveryDate}</td>
                          <td>{r.distributorName}</td>
                          <td className="mono">{r.vanNumberSnapshot ?? '—'}</td>
                          <td className="num">{r.stopCount ?? 0}</td>
                          <td><StatusBadge status={r.status} /></td>
                          <td><button type="button" className="btn btn-sm btn-primary" onClick={() => void handleOpenRun(r.id)}>{t('deliveries.manageStops')}</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {runsData && (
                  <PaginationControls
                    page={runsData.pagination.page}
                    totalPages={runsData.pagination.totalPages}
                    total={runsData.pagination.total}
                    onPageChange={setPage}
                  />
                )}
              </>
            )}
          </div>
        </>
      )}

      {viewing && (
        <Modal title={`${viewing.runNumber} — ${viewing.distributorName}`} onClose={() => setViewing(null)}>
          <div className="form-grid" style={{ marginBottom: 14 }}>
            <div><strong>{t('dateLabel')}:</strong> {viewing.deliveryDate}</div>
            <div><strong>{t('deliveries.vanSnapshot')}:</strong> <span className="mono">{viewing.vanNumberSnapshot ?? '—'}</span></div>
            <div><strong>{t('status')}:</strong> <StatusBadge status={viewing.status} /></div>
          </div>

          <div className="btn-row" style={{ marginBottom: 14 }}>
            {viewing.status === 'planned' && <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleRunStatus(viewing, 'in_progress')}>{t('deliveries.startRun')}</button>}
            {(viewing.status === 'planned' || viewing.status === 'in_progress') && (
              <>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleRunStatus(viewing, 'completed')}>{t('deliveries.markCompleted')}</button>
                <button type="button" className="btn btn-sm btn-danger" onClick={() => void handleRunStatus(viewing, 'cancelled')}>{t('deliveries.cancelRun')}</button>
              </>
            )}
          </div>

          <div className="table-wrap">
            <table className="line-items-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th style={{ minWidth: 150 }}>{t('customer')}</th>
                  <th>{t('deliveries.waterCol')}</th>
                  <th>{t('deliveries.milkCol')}</th>
                  <th>{t('deliveries.emptyCan')}</th>
                  <th>{t('deliveries.cashCol')} (₹)</th>
                  <th>{t('status')}</th>
                  <th>{t('save')}</th>
                </tr>
              </thead>
              <tbody>
                {(viewing.stops ?? []).map((stop) => (
                  <StopEditorRow
                    key={stop.id}
                    stop={stop}
                    disabled={viewing.status === 'cancelled'}
                    onSave={(patch) => void handleUpdateStop(viewing.id, stop, patch)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}
    </>
  );
}

function StopEditorRow({ stop, disabled, onSave }) {
  const { t, statusLabel } = useLanguage();
  const [delivered, setDelivered] = useState(String(stop.deliveredQuantity));
  const [milk, setMilk] = useState(String(stop.milkQuantity ?? 0));
  const [empties, setEmpties] = useState(String(stop.emptyCansReturned));
  const [cash, setCash] = useState(paiseToInput(stop.cashCollectedPaise));
  const [status, setStatus] = useState(stop.status);

  return (
    <tr>
      <td>{stop.stopNumber}</td>
      <td>
        <strong>{stop.customerNameSnapshot}</strong>
        <div className="mono" style={{ fontSize: 11, color: '#4b5e78' }}>{stop.customerAccountNumber}</div>
      </td>
      <td><input type="number" min="0" step="0.001" value={delivered} disabled={disabled} onChange={(e) => setDelivered(e.target.value)} style={{ width: 70 }} /></td>
      <td><input type="number" min="0" step="0.001" value={milk} disabled={disabled} onChange={(e) => setMilk(e.target.value)} style={{ width: 70 }} /></td>
      <td><input type="number" min="0" step="0.001" value={empties} disabled={disabled} onChange={(e) => setEmpties(e.target.value)} style={{ width: 70 }} /></td>
      <td><input value={cash} disabled={disabled} onChange={(e) => setCash(e.target.value)} style={{ width: 80 }} /></td>
      <td>
        <select value={status} disabled={disabled} onChange={(e) => setStatus(e.target.value)}>
          <option value="pending">{statusLabel('pending')}</option>
          <option value="delivered">{statusLabel('delivered')}</option>
          <option value="partial">{statusLabel('partial')}</option>
          <option value="skipped">{statusLabel('skipped')}</option>
        </select>
      </td>
      <td>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={disabled}
          onClick={() => onSave({
            deliveredQuantity: Number(delivered) || 0,
            milkQuantity: Number(milk) || 0,
            emptyCansReturned: Number(empties) || 0,
            cashCollectedPaise: parseRupeesToPaise(cash || '0'),
            status,
          })}
        >
          {t('save')}
        </button>
      </td>
    </tr>
  );
}
