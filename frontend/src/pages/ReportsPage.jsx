import { useCallback, useEffect, useState } from 'react';
import { apiRequest, buildQuery } from '../api/client.js';
import { AlertBanner, LoadingState, PaginationControls } from '../components/ui.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatPaise } from '../lib/format.js';

function downloadCsv(filename, headers, rows) {
  const escape = (cell) => {
    const str = String(cell);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsPage({ initialTab = 'balances' }) {
  const { t, statusLabel } = useLanguage();
  const [tab, setTab] = useState(initialTab);
  const [distributors, setDistributors] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [error, setError] = useState(null);

  const [balDistId, setBalDistId] = useState('');
  const [balSearch, setBalSearch] = useState('');
  const [nonZeroOnly, setNonZeroOnly] = useState(false);
  const [balPage, setBalPage] = useState(1);
  const [balances, setBalances] = useState(null);
  const [balLoading, setBalLoading] = useState(false);

  const [stmtDistId, setStmtDistId] = useState('');
  const [stmtCustomerId, setStmtCustomerId] = useState('');
  const [stmtFrom, setStmtFrom] = useState('');
  const [stmtTo, setStmtTo] = useState('');
  const [statement, setStatement] = useState(null);
  const [stmtLoading, setStmtLoading] = useState(false);

  const [paidDistId, setPaidDistId] = useState('');
  const [paidFrom, setPaidFrom] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [paidPage, setPaidPage] = useState(1);
  const [paidBills, setPaidBills] = useState(null);
  const [paidLoading, setPaidLoading] = useState(false);

  useEffect(() => {
    Promise.all([
      apiRequest('/api/distributors?limit=100'),
      apiRequest('/api/customers?limit=100'),
    ])
      .then(([d, c]) => {
        setDistributors(d.items);
        setCustomers(c.items);
      })
      .catch(() => {});
  }, []);

  const loadBalances = useCallback(async () => {
    setBalLoading(true);
    setError(null);
    try {
      const res = await apiRequest(
        `/api/reports/balances${buildQuery({ distributorId: balDistId, search: balSearch, nonZeroOnly: nonZeroOnly ? 'true' : 'false', page: balPage, limit: 25 })}`,
      );
      setBalances(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load balances report.');
    } finally {
      setBalLoading(false);
    }
  }, [balDistId, balSearch, nonZeroOnly, balPage]);

  const loadStatement = useCallback(async () => {
    if (!stmtCustomerId) {
      setStatement(null);
      return;
    }
    setStmtLoading(true);
    setError(null);
    try {
      const res = await apiRequest(
        `/api/reports/customer-statement${buildQuery({ customerId: stmtCustomerId, fromDate: stmtFrom, toDate: stmtTo })}`,
      );
      setStatement(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load customer statement.');
    } finally {
      setStmtLoading(false);
    }
  }, [stmtCustomerId, stmtFrom, stmtTo]);

  const loadPaidBills = useCallback(async () => {
    setPaidLoading(true);
    setError(null);
    try {
      const res = await apiRequest(
        `/api/reports/paid-bills${buildQuery({ distributorId: paidDistId, fromDate: paidFrom, toDate: paidTo, page: paidPage, limit: 25 })}`,
      );
      setPaidBills(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load paid bills.');
    } finally {
      setPaidLoading(false);
    }
  }, [paidDistId, paidFrom, paidTo, paidPage]);

  useEffect(() => { if (tab === 'balances') void loadBalances(); }, [tab, loadBalances]);
  useEffect(() => { if (tab === 'statement') void loadStatement(); }, [tab, loadStatement]);
  useEffect(() => { if (tab === 'paid') void loadPaidBills(); }, [tab, loadPaidBills]);

  const stmtFilteredCustomers = stmtDistId
    ? customers.filter((c) => c.distributorId === stmtDistId)
    : customers;

  const handleStmtDistributorPick = (distId) => {
    setStmtDistId(distId);
    if (!distId) {
      setStmtCustomerId('');
      return;
    }
    const matching = customers.filter((c) => c.distributorId === distId);
    setStmtCustomerId(matching.length === 1 ? matching[0].id : '');
  };

  const exportBalancesCsv = () => {
    if (!balances) return;
    downloadCsv(
      'customer-balances.csv',
      ['Account #', 'Customer', 'Distributor', 'Phone', 'Total Debit (INR)', 'Total Credit (INR)', 'Balance (INR)'],
      balances.items.map((r) => [
        r.accountNumber, r.customerName, r.distributorName ?? '', r.contactPhone ?? '',
        (r.totalDebitPaise / 100).toFixed(2), (r.totalCreditPaise / 100).toFixed(2), (r.balancePaise / 100).toFixed(2),
      ]),
    );
  };

  const exportStatementCsv = () => {
    if (!statement) return;
    downloadCsv(
      `statement-${statement.customer.accountNumber}.csv`,
      ['Date', 'Type', 'Memo', 'Debit (INR)', 'Credit (INR)', 'Running Balance (INR)'],
      statement.entries.map((e) => [
        e.entryDate, e.entryType, e.memo ?? '',
        (e.debitPaise / 100).toFixed(2), (e.creditPaise / 100).toFixed(2), (e.runningBalancePaise / 100).toFixed(2),
      ]),
    );
  };

  return (
    <>
      {error && <AlertBanner kind="error" message={error} onClose={() => setError(null)} />}

      <div className="tabs no-print">
        <button type="button" className={`tab-btn ${tab === 'balances' ? 'active' : ''}`} onClick={() => setTab('balances')}>{t('reports.balancesTab')}</button>
        <button type="button" className={`tab-btn ${tab === 'statement' ? 'active' : ''}`} onClick={() => setTab('statement')}>{t('reports.statementTab')}</button>
        <button type="button" className={`tab-btn ${tab === 'paid' ? 'active' : ''}`} onClick={() => setTab('paid')}>{t('reports.paidTab')}</button>
      </div>

      {tab === 'balances' && (
        <div className="card">
          <div className="card-header no-print">
            <h2 className="card-title">{t('reports.balanceListTitle')}</h2>
            <div className="toolbar">
              <div className="field">
                <label htmlFor="bal-search">{t('search')}</label>
                <input id="bal-search" value={balSearch} onChange={(e) => { setBalSearch(e.target.value); setBalPage(1); }} />
              </div>
              <div className="field">
                <label htmlFor="bal-dist">{t('distributor')}</label>
                <select id="bal-dist" value={balDistId} onChange={(e) => { setBalDistId(e.target.value); setBalPage(1); }}>
                  <option value="">{t('all')}</option>
                  {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, paddingBottom: 8, color: '#fff' }}>
                <input type="checkbox" checked={nonZeroOnly} onChange={(e) => { setNonZeroOnly(e.target.checked); setBalPage(1); }} />
                {t('reports.nonZeroOnly')}
              </label>
              <button type="button" className="btn" onClick={exportBalancesCsv} disabled={!balances?.items.length}>{t('exportCsv')}</button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>{t('print')}</button>
            </div>
          </div>

          {balances && (
            <div className="stats-grid" style={{ marginBottom: 16 }}>
              <div className="stat-card"><div className="stat-label">{t('dashboard.totalReceivable')}</div><div className="stat-value">{formatPaise(balances.summary.totalReceivablePaise)}</div></div>
              <div className="stat-card" style={{ borderLeftColor: '#146335' }}><div className="stat-label">{t('dashboard.customerAdvances')}</div><div className="stat-value">{formatPaise(balances.summary.totalAdvancePaise)}</div></div>
              <div className="stat-card" style={{ borderLeftColor: '#0f3f80' }}><div className="stat-label">{t('dashboard.netBalance')}</div><div className="stat-value">{formatPaise(balances.summary.netBalancePaise)}</div></div>
            </div>
          )}

          {balLoading ? <LoadingState /> : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t('accountNo')}</th>
                      <th>{t('customer')}</th>
                      <th>{t('distributor')}</th>
                      <th className="num">{t('reports.totalDebit')}</th>
                      <th className="num">{t('reports.totalCredit')}</th>
                      <th className="num">{t('balance')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(!balances || balances.items.length === 0) ? (
                      <tr><td colSpan={6} className="empty-state">{t('reports.noRecords')}</td></tr>
                    ) : balances.items.map((r) => (
                      <tr key={r.customerId}>
                        <td className="mono">{r.accountNumber}</td>
                        <td><strong>{r.customerName}</strong></td>
                        <td>{r.distributorName ?? '—'}</td>
                        <td className="num">{formatPaise(r.totalDebitPaise)}</td>
                        <td className="num">{formatPaise(r.totalCreditPaise)}</td>
                        <td className="num" style={{ fontWeight: 700, color: r.balancePaise < 0 ? '#146335' : r.balancePaise > 0 ? '#9c1d1d' : undefined }}>
                          {formatPaise(r.balancePaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {balances && (
                <PaginationControls
                  page={balances.pagination.page}
                  totalPages={balances.pagination.totalPages}
                  total={balances.pagination.total}
                  onPageChange={setBalPage}
                />
              )}
            </>
          )}
        </div>
      )}

      {tab === 'statement' && (
        <div className="card print-doc">
          <div className="card-header no-print">
            <h2 className="card-title">{t('reports.statementTitle')}</h2>
            <div className="toolbar">
              <div className="field">
                <label htmlFor="stmt-dist">{t('distributor')}</label>
                <select id="stmt-dist" value={stmtDistId} onChange={(e) => handleStmtDistributorPick(e.target.value)}>
                  <option value="">{t('all')}</option>
                  {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="stmt-cust">{t('customer')} *</label>
                <select id="stmt-cust" value={stmtCustomerId} onChange={(e) => setStmtCustomerId(e.target.value)}>
                  <option value="">{t('selectCustomer')}</option>
                  {stmtFilteredCustomers.map((c) => <option key={c.id} value={c.id}>{c.accountNumber} — {c.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="stmt-from">{t('fromDate')}</label>
                <input id="stmt-from" type="date" value={stmtFrom} onChange={(e) => setStmtFrom(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="stmt-to">{t('toDate')}</label>
                <input id="stmt-to" type="date" value={stmtTo} onChange={(e) => setStmtTo(e.target.value)} />
              </div>
              <button type="button" className="btn btn-primary" onClick={() => void loadStatement()} disabled={!stmtCustomerId}>{t('reports.loadBtn')}</button>
              <button type="button" className="btn" onClick={exportStatementCsv} disabled={!statement}>{t('exportCsv')}</button>
              <button type="button" className="btn" onClick={() => window.print()} disabled={!statement}>{t('print')}</button>
            </div>
          </div>

          {stmtLoading ? <LoadingState /> : !statement ? (
            <div className="empty-state">{t('reports.selectCustomerPrompt')}</div>
          ) : (
            <div className="statement-sheet">
              <div className="print-doc-header">
                <div>
                  <h2 style={{ fontSize: 18, color: '#0b2d5c' }}>{statement.customer.name}</h2>
                  <p style={{ fontSize: 12, color: '#4d637d' }}>
                    {t('accountNo')}: {statement.customer.accountNumber} · {t('distributor')}: {statement.customer.distributorName ?? t('unassigned')}
                  </p>
                </div>
                <div className="print-doc-meta">
                  <div>{t('reports.period')}: {statement.fromDate ?? t('reports.start')} → {statement.toDate ?? t('reports.today')}</div>
                  <div>{t('reports.openingBalance')}: <strong>{formatPaise(statement.openingBalancePaise)}</strong></div>
                  <div>{t('reports.closingBalance')}: <strong>{formatPaise(statement.closingBalancePaise)}</strong></div>
                </div>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t('dateLabel')}</th>
                      <th>{t('reports.type')}</th>
                      <th>{t('reports.memo')}</th>
                      <th className="num">{t('debit')}</th>
                      <th className="num">{t('credit')}</th>
                      <th className="num">{t('reports.runningBalance')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style={{ background: '#f3f7fd' }}>
                      <td>{statement.fromDate ?? '—'}</td>
                      <td><strong>{t('reports.openingBalance')}</strong></td>
                      <td />
                      <td className="num">—</td>
                      <td className="num">—</td>
                      <td className="num"><strong>{formatPaise(statement.openingBalancePaise)}</strong></td>
                    </tr>
                    {statement.entries.length === 0 ? (
                      <tr><td colSpan={6} className="empty-state">{t('reports.noEntries')}</td></tr>
                    ) : statement.entries.map((entry) => (
                      <tr key={entry.id}>
                        <td>{entry.entryDate}</td>
                        <td>{statusLabel(entry.entryType)}</td>
                        <td>{entry.memo ?? '—'}</td>
                        <td className="num">{entry.debitPaise > 0 ? formatPaise(entry.debitPaise) : '—'}</td>
                        <td className="num">{entry.creditPaise > 0 ? formatPaise(entry.creditPaise) : '—'}</td>
                        <td className="num"><strong>{formatPaise(entry.runningBalancePaise)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="totals-box" style={{ marginTop: 14 }}>
                <div className="totals-row"><span>{t('reports.openingBalance')}</span><span>{formatPaise(statement.openingBalancePaise)}</span></div>
                <div className="totals-row"><span>{t('reports.periodDebits')}</span><span>+ {formatPaise(statement.periodDebitPaise)}</span></div>
                <div className="totals-row"><span>{t('reports.periodCredits')}</span><span>- {formatPaise(statement.periodCreditPaise)}</span></div>
                <div className="totals-row grand"><span>{t('reports.closingBalance')}</span><span>{formatPaise(statement.closingBalancePaise)}</span></div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'paid' && (
        <div className="card">
          <div className="card-header no-print">
            <h2 className="card-title">{t('reports.paidTitle')}</h2>
            <div className="toolbar">
              <div className="field">
                <label htmlFor="paid-dist">{t('distributor')}</label>
                <select id="paid-dist" value={paidDistId} onChange={(e) => { setPaidDistId(e.target.value); setPaidPage(1); }}>
                  <option value="">{t('all')}</option>
                  {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="paid-from">{t('fromDate')}</label>
                <input id="paid-from" type="date" value={paidFrom} onChange={(e) => { setPaidFrom(e.target.value); setPaidPage(1); }} />
              </div>
              <div className="field">
                <label htmlFor="paid-to">{t('toDate')}</label>
                <input id="paid-to" type="date" value={paidTo} onChange={(e) => { setPaidTo(e.target.value); setPaidPage(1); }} />
              </div>
            </div>
          </div>

          {paidBills && (
            <div className="stats-grid" style={{ marginBottom: 16 }}>
              <div className="stat-card">
                <div className="stat-label">{t('reports.totalBilledPaid')}</div>
                <div className="stat-value">{formatPaise(paidBills.summary.totalBilledPaise)}</div>
              </div>
            </div>
          )}

          {paidLoading ? <LoadingState /> : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t('billNo')}</th>
                      <th>{t('dateLabel')}</th>
                      <th>{t('customer')}</th>
                      <th>{t('distributor')}</th>
                      <th>{t('reports.lastPaid')}</th>
                      <th className="num">{t('total')}</th>
                      <th className="num">{t('paid')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(!paidBills || paidBills.items.length === 0) ? (
                      <tr><td colSpan={7} className="empty-state">{t('reports.noPaidBills')}</td></tr>
                    ) : paidBills.items.map((b) => (
                      <tr key={b.invoiceId}>
                        <td className="mono">{b.billNumber}</td>
                        <td>{b.invoiceDate}</td>
                        <td>{b.customerName}</td>
                        <td>{b.distributorName ?? '—'}</td>
                        <td>{b.lastPaymentDate ?? '—'}</td>
                        <td className="num">{formatPaise(b.totalPaise)}</td>
                        <td className="num">{formatPaise(b.paidPaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {paidBills && (
                <PaginationControls
                  page={paidBills.pagination.page}
                  totalPages={paidBills.pagination.totalPages}
                  total={paidBills.pagination.total}
                  onPageChange={setPaidPage}
                />
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
