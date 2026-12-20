import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';

export function TOTPChallenge({
  open,
  title = 'Step-Up TOTP Verification Required',
  description = 'Enter a fresh 6-digit code from your authenticator app to authorize this action.',
  targetSummary,
  actionLabel = 'Verify & Execute',
  busy = false,
  error = '',
  onSubmit,
  onCancel,
}) {
  const [code, setCode] = useState('');

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = code.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleaned)) return;
    onSubmit(cleaned, () => setCode(''));
  };

  return (
    <div className="nx-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="nx-totp-title">
      <form className="nx-modal" onSubmit={handleSubmit}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ShieldCheck size={20} style={{ color: 'var(--nx-accent)' }} aria-hidden="true" />
          <h2 id="nx-totp-title" className="nx-modal-title">
            {title}
          </h2>
        </div>

        <p style={{ margin: 0, color: 'var(--nx-text-secondary)', fontSize: 13.5 }}>{description}</p>

        {targetSummary ? <div className="nx-code-box">{targetSummary}</div> : null}

        <div className="nx-field">
          <label className="nx-label" htmlFor="nx-stepup-totp-input">
            6-digit Authenticator Code (RFC 6238)
          </label>
          <input
            id="nx-stepup-totp-input"
            className="nx-input mono"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            autoFocus
            required
          />
          {error ? <div className="nx-field-error" role="alert">{error}</div> : null}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            className="nx-btn"
            onClick={() => {
              setCode('');
              onCancel();
            }}
            disabled={busy}
          >
            Cancel
          </button>
          <button type="submit" className="nx-btn nx-btn-primary" disabled={busy || code.length !== 6}>
            {busy ? 'Verifying…' : actionLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
