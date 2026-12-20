import { Inbox, AlertCircle, Loader2 } from 'lucide-react';

export function EmptyState({ title = 'No data available', message = 'There are no items to display yet.', action }) {
  return (
    <div
      className="nx-subpanel"
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '28px 16px', gap: 8 }}
    >
      <Inbox size={26} style={{ color: 'var(--nx-text-secondary)' }} aria-hidden="true" />
      <div style={{ fontWeight: 600 }}>{title}</div>
      {message ? <div style={{ color: 'var(--nx-text-secondary)', fontSize: 13 }}>{message}</div> : null}
      {action ? <div style={{ marginTop: 6 }}>{action}</div> : null}
    </div>
  );
}

export function ErrorState({ title = 'Failed to load data', message, onRetry }) {
  return (
    <div className="nx-banner nx-banner-critical" role="alert" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <AlertCircle size={18} style={{ color: 'var(--nx-critical)' }} aria-hidden="true" />
        <div>
          <div style={{ fontWeight: 600 }}>{title}</div>
          {message ? <div style={{ color: 'var(--nx-text-secondary)', fontSize: 12.5 }}>{message}</div> : null}
        </div>
      </div>
      {onRetry ? (
        <button type="button" className="nx-btn nx-btn-sm" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function LoadingState({ label = 'Loading data…' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 24, color: 'var(--nx-text-secondary)' }}
    >
      <Loader2 size={18} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
