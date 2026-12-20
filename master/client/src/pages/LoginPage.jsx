import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, KeyRound, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export function LoginPage() {
  const navigate = useNavigate();
  const { setAuthenticated } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/api/auth/demo-status')
      .then((res) => setDemoEnabled(Boolean(res?.enabled)))
      .catch(() => setDemoEnabled(false));
  }, []);

  const handleDemoLogin = async () => {
    setError('');
    setBusy(true);
    try {
      const data = await apiFetch('/api/auth/demo-login', { method: 'POST' });
      setAuthenticated(data);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: {
          email,
          password,
          ...(useRecovery ? { recoveryCode } : { totpCode }),
        },
      });
      setAuthenticated(data);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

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
            <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
              Sign in to the Infrastructure Control Plane
            </div>
          </div>
        </div>

        <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 16px' }}>Sign In</h1>

        {error ? (
          <div className="nx-banner nx-banner-critical" role="alert" style={{ marginBottom: 14 }}>
            {error}
          </div>
        ) : null}

        <form className="nx-form" onSubmit={handleLogin}>
          <div className="nx-field">
            <label className="nx-label" htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              className="nx-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="username"
            />
          </div>

          <div className="nx-field">
            <label className="nx-label" htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              className="nx-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>

          {!useRecovery ? (
            <div className="nx-field">
              <label className="nx-label" htmlFor="login-totp">TOTP Authenticator Code (6 digits)</label>
              <input
                id="login-totp"
                className="nx-input mono"
                inputMode="numeric"
                placeholder="000000"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                autoComplete="one-time-code"
              />
            </div>
          ) : (
            <div className="nx-field">
              <label className="nx-label" htmlFor="login-recovery">Single-Use Recovery Code</label>
              <input
                id="login-recovery"
                className="nx-input mono"
                placeholder="XXXXX-XXXXX"
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                required
              />
            </div>
          )}

          <button type="submit" className="nx-btn nx-btn-primary" disabled={busy}>
            <ShieldCheck size={16} aria-hidden="true" />
            <span>{busy ? 'Authenticating…' : 'Sign In with MFA'}</span>
          </button>

          <button
            type="button"
            className="nx-btn nx-btn-sm"
            onClick={() => {
              setUseRecovery(!useRecovery);
              setError('');
            }}
          >
            <KeyRound size={14} aria-hidden="true" />
            <span>{useRecovery ? 'Use authenticator app instead' : 'Use a single-use recovery code'}</span>
          </button>

          {demoEnabled ? (
            <button
              type="button"
              className="nx-btn nx-btn-sm"
              disabled={busy}
              onClick={handleDemoLogin}
            >
              <Eye size={14} aria-hidden="true" />
              <span>Demo Login (Read-Only / Simulated)</span>
            </button>
          ) : null}
        </form>

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--nx-border)', fontSize: 13, color: 'var(--nx-text-secondary)' }}>
          Need an organization account? <Link to="/signup">Create Account</Link>
        </div>
      </div>
    </div>
  );
}
