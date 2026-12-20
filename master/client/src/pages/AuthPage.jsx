import { useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export function AuthPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setAuthenticated } = useAuth();

  const initialToken = searchParams.get('token') || '';
  const [mode, setMode] = useState(initialToken ? 'verify-email' : 'login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);

  const [verifyToken, setVerifyToken] = useState(initialToken);
  const [totpSetup, setTotpSetup] = useState(null);
  const [recoveryCodes, setRecoveryCodes] = useState(null);
  const [devEmailToken, setDevEmailToken] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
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

  const handleSignup = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const data = await apiFetch('/api/auth/signup', {
        method: 'POST',
        body: { name, email, password, organizationName },
      });
      setTotpSetup(data.totpSetup);
      setMessage(data.message);
      if (data.emailVerification?.devVerificationToken) {
        setDevEmailToken(data.emailVerification.devVerificationToken);
        setVerifyToken(data.emailVerification.devVerificationToken);
      }
      setMode('enroll-totp');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyEnrollment = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const data = await apiFetch('/api/auth/totp/verify-enrollment', {
        method: 'POST',
        body: { enrollmentToken: totpSetup.enrollmentToken, totpCode },
      });
      setRecoveryCodes(data.recoveryCodes || []);
      setMessage(data.message);
      setTotpCode('');
      setMode('recovery-codes');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyEmail = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const data = await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        body: { token: verifyToken.trim() },
      });
      setMessage(data.message);
      setMode('login');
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
      <div className="nx-panel" style={{ width: '100%', maxWidth: 460, padding: 26 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <div className="nx-brand-mark" aria-hidden="true">N</div>
          <div>
            <div className="nx-brand-name">NEXUS</div>
            <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
              Infrastructure Monitoring &amp; Controlled Administration
            </div>
          </div>
        </div>

        <div className="nx-tabs" style={{ marginBottom: 18 }}>
          <button type="button" className={`nx-tab ${mode === 'login' ? 'active' : ''}`} onClick={() => { setMode('login'); setError(''); }}>
            Sign In
          </button>
          <button type="button" className={`nx-tab ${mode === 'signup' ? 'active' : ''}`} onClick={() => { setMode('signup'); setError(''); }}>
            Create Account
          </button>
          <button type="button" className={`nx-tab ${mode === 'verify-email' ? 'active' : ''}`} onClick={() => { setMode('verify-email'); setError(''); }}>
            Verify Email
          </button>
        </div>

        {error ? (
          <div className="nx-banner nx-banner-critical" role="alert" style={{ marginBottom: 14 }}>
            {error}
          </div>
        ) : null}

        {message ? (
          <div className="nx-banner nx-banner-info" role="status" style={{ marginBottom: 14 }}>
            {message}
          </div>
        ) : null}

        {mode === 'login' ? (
          <form className="nx-form" onSubmit={handleLogin}>
            <div className="nx-field">
              <label className="nx-label" htmlFor="login-email">Email</label>
              <input id="login-email" type="email" className="nx-input" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
            </div>

            <div className="nx-field">
              <label className="nx-label" htmlFor="login-password">Password</label>
              <input id="login-password" type="password" className="nx-input" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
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
              onClick={() => { setUseRecovery(!useRecovery); setError(''); }}
            >
              <KeyRound size={14} aria-hidden="true" />
              <span>{useRecovery ? 'Use authenticator app instead' : 'Use a single-use recovery code'}</span>
            </button>
          </form>
        ) : null}

        {mode === 'signup' ? (
          <form className="nx-form" onSubmit={handleSignup}>
            <div className="nx-field">
              <label className="nx-label" htmlFor="signup-name">Full Name</label>
              <input id="signup-name" className="nx-input" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="nx-field">
              <label className="nx-label" htmlFor="signup-org">Organization / Workspace Name</label>
              <input id="signup-org" className="nx-input" value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} required />
            </div>
            <div className="nx-field">
              <label className="nx-label" htmlFor="signup-email">Email</label>
              <input id="signup-email" type="email" className="nx-input" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="nx-field">
              <label className="nx-label" htmlFor="signup-password">Password (min 10 chars, upper/lower/digit)</label>
              <input id="signup-password" type="password" className="nx-input" value={password} onChange={(e) => setPassword(e.target.value)} minLength={10} required />
            </div>
            <button type="submit" className="nx-btn nx-btn-primary" disabled={busy}>
              {busy ? 'Creating Account…' : 'Create Account & Setup TOTP'}
            </button>
            <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
              Accounts cannot become active until both email verification and mandatory RFC 6238 TOTP enrollment succeed.
            </div>
          </form>
        ) : null}

        {mode === 'enroll-totp' && totpSetup ? (
          <form className="nx-form" onSubmit={handleVerifyEnrollment}>
            <div style={{ fontWeight: 600 }}>Mandatory TOTP Authenticator Enrollment</div>
            <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)' }}>
              Scan this QR code with your authenticator app, then enter the 6-digit code to verify enrollment.
            </div>
            <div style={{ display: 'grid', placeItems: 'center', padding: 12, background: '#F5F7FA', borderRadius: 8 }}>
              <img src={totpSetup.qrDataUrl} alt="TOTP Authenticator QR Code" width={210} height={210} />
            </div>
            <div className="nx-code-box" style={{ fontSize: 11.5 }}>{totpSetup.provisioningUri}</div>
            {devEmailToken ? (
              <div className="nx-banner" style={{ fontSize: 12 }}>
                SMTP not configured (non-prod). Email verification token: <span className="mono">{devEmailToken}</span>
              </div>
            ) : null}
            <div className="nx-field">
              <label className="nx-label" htmlFor="enroll-totp-code">First 6-Digit Code</label>
              <input
                id="enroll-totp-code"
                className="nx-input mono"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
            </div>
            <button type="submit" className="nx-btn nx-btn-primary" disabled={busy || totpCode.length !== 6}>
              {busy ? 'Verifying…' : 'Verify & Generate Recovery Codes'}
            </button>
          </form>
        ) : null}

        {mode === 'recovery-codes' && recoveryCodes ? (
          <div className="nx-form">
            <div style={{ fontWeight: 600, color: 'var(--nx-warning)' }}>
              Save Your Single-Use Recovery Codes Now
            </div>
            <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)' }}>
              Each code can be used once if you lose your authenticator app. They are stored hashed and will never be displayed again.
            </div>
            <div className="nx-code-box" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {recoveryCodes.map((code) => (
                <span key={code}>{code}</span>
              ))}
            </div>
            <button
              type="button"
              className="nx-btn nx-btn-primary"
              onClick={() => setMode(devEmailToken ? 'verify-email' : 'login')}
            >
              {devEmailToken ? 'Continue to Verify Email' : 'Continue to Sign In'}
            </button>
          </div>
        ) : null}

        {mode === 'verify-email' ? (
          <form className="nx-form" onSubmit={handleVerifyEmail}>
            <div className="nx-field">
              <label className="nx-label" htmlFor="verify-token">Email Verification Token</label>
              <input
                id="verify-token"
                className="nx-input mono"
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="nx-btn nx-btn-primary" disabled={busy}>
              {busy ? 'Verifying…' : 'Verify Email'}
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
