import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { LoadingState } from '../components/States.jsx';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [status, setStatus] = useState(token ? 'verifying' : 'error'); // verifying | success | error
  const [message, setMessage] = useState(
    token ? '' : 'Missing email verification token. Open the verification link from your email.'
  );

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    apiFetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then((res) => {
        if (cancelled) return;
        setStatus('success');
        setMessage(res.message || 'Email verified successfully.');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('error');
        setMessage(err.message || 'Email verification failed.');
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: 20,
        background: 'var(--nx-bg-app)',
      }}
    >
      <div className="nx-panel" style={{ width: '100%', maxWidth: 440, padding: 26 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <div className="nx-brand-mark" aria-hidden="true">N</div>
          <div>
            <div className="nx-brand-name">NEXUS</div>
            <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>Email Verification</div>
          </div>
        </div>

        {status === 'verifying' ? <LoadingState label="Verifying your email address…" /> : null}

        {status === 'success' ? (
          <div className="nx-form">
            <div className="nx-banner nx-banner-info" role="status">
              <CheckCircle2 size={18} style={{ color: 'var(--nx-success)', flexShrink: 0 }} aria-hidden="true" />
              <span>{message}</span>
            </div>
            <Link to="/login" className="nx-btn nx-btn-primary" style={{ textAlign: 'center' }}>
              Continue to Sign In
            </Link>
          </div>
        ) : null}

        {status === 'error' ? (
          <div className="nx-form">
            <div className="nx-banner nx-banner-critical" role="alert">
              <XCircle size={18} style={{ color: 'var(--nx-critical)', flexShrink: 0 }} aria-hidden="true" />
              <span>{message}</span>
            </div>
            <Link to="/login" className="nx-btn" style={{ textAlign: 'center' }}>
              Back to Sign In
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
