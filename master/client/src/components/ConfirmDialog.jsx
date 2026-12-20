import { AlertTriangle } from 'lucide-react';

export function ConfirmDialog({
  open,
  title,
  description,
  targetSummary,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
  children,
}) {
  if (!open) return null;

  return (
    <div className="nx-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="nx-confirm-title">
      <div className="nx-modal">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {danger ? (
            <AlertTriangle size={20} style={{ color: 'var(--nx-critical)' }} aria-hidden="true" />
          ) : null}
          <h2 id="nx-confirm-title" className="nx-modal-title">
            {title}
          </h2>
        </div>

        {description ? <p style={{ margin: 0, color: 'var(--nx-text-secondary)' }}>{description}</p> : null}

        {targetSummary ? <div className="nx-code-box">{targetSummary}</div> : null}

        {children}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
          <button type="button" className="nx-btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={`nx-btn ${danger ? 'nx-btn-danger' : 'nx-btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
