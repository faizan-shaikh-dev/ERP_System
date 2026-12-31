import { useLanguage } from '../context/LanguageContext.jsx';

export function LanguageSwitcher() {
  const { lang, setLang, languages, t } = useLanguage();
  return (
    <div className="lang-switcher no-print" role="group" aria-label={t('languageLabel')}>
      {languages.map((item) => (
        <button
          key={item.code}
          type="button"
          className={`lang-btn ${lang === item.code ? 'active' : ''}`}
          onClick={() => setLang(item.code)}
          aria-pressed={lang === item.code}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function StatusBadge({ status }) {
  const { statusLabel } = useLanguage();
  const normalized = String(status ?? '').toLowerCase();
  let cls = 'badge-neutral';
  if (['active', 'posted', 'fulfilled', 'completed', 'delivered'].includes(normalized)) {
    cls = 'badge-success';
  } else if (['draft', 'booked', 'confirmed', 'planned', 'in_progress', 'dispatched', 'partial', 'pending', 'water'].includes(normalized)) {
    cls = 'badge-info';
  } else if (['milk'].includes(normalized)) {
    cls = 'badge-warning';
  } else if (['void', 'reversed', 'cancelled', 'inactive'].includes(normalized)) {
    cls = 'badge-danger';
  } else if (['skipped'].includes(normalized)) {
    cls = 'badge-warning';
  }
  return <span className={`badge ${cls}`}>{statusLabel(status)}</span>;
}

export function AlertBanner({ kind, message, onClose }) {
  const { t } = useLanguage();
  return (
    <div className={`alert alert-${kind}`} role="alert" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
      <span>{message}</span>
      {onClose && (
        <button type="button" className="btn btn-sm no-print" onClick={onClose}>
          {t('dismiss')}
        </button>
      )}
    </div>
  );
}

export function LoadingState({ label }) {
  const { t } = useLanguage();
  return <div className="empty-state">{label ?? t('loading')}</div>;
}

export function EmptyState({ label }) {
  return <div className="empty-state">{label}</div>;
}

export function Modal({ title, onClose, children }) {
  const { t } = useLanguage();
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-card">
        <div className="card-header no-print">
          <h3 className="card-title">{title}</h3>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            {t('close')}
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function PaginationControls({ page, totalPages, total, onPageChange }) {
  const { t } = useLanguage();
  return (
    <div className="pagination">
      <span>
        {total} {t('records')}
        {totalPages > 0 ? ` — ${t('pageOf', { page, total: totalPages })}` : ''}
      </span>
      <div className="btn-row">
        <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          {t('previous')}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={totalPages === 0 || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          {t('next')}
        </button>
      </div>
    </div>
  );
}
