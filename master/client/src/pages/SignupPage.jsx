import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';

export function SignupPage() {
  const [step, setStep] = useState('signup'); // signup | enroll-totp | recovery-codes
  const [name, setName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');

  const [totpSetup, setTotpSetup] = useState(null);
  const [recoveryCodes, setRecoveryCodes] = useState(null);
  const [emailDelivered, setEmailDelivered] = useState(true);
  const [devEmailToken, setDevEmailToken] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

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
      setEmailDelivered(Boolean(data.emailVerification?.delivered));
      if (data.emailVerification?.devVerificationToken) {
        setDevEmailToken(data.emailVerification.devVerificationToken);
      }
      setStep('enroll-totp');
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
      setStep('recovery-codes');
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
              Create Organization &amp; Enroll Mandatory TOTP
            </div>
          </div>
        </div>

        <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 16px' }}>Create Account</h1>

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

        {step === 'signup' ? (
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
              Accounts cannot become active until both email verification (via the emailed link) and mandatory RFC 6238 TOTP enrollment succeed.
            </div>
          </form>
        ) : null}

        {step === 'enroll-totp' && totpSetup ? (
          <form className="nx-form" onSubmit={handleVerifyEnrollment}>
            <div style={{ fontWeight: 600 }}>Mandatory TOTP Authenticator Enrollment</div>
            <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)' }}>
              Scan this QR code with your authenticator app, then enter the 6-digit code to verify enrollment.
            </div>
            <div style={{ display: 'grid', placeItems: 'center', padding: 12, background: '#F5F7FA', borderRadius: 8 }}>
              <img src={totpSetup.qrDataUrl} alt="TOTP Authenticator QR Code" width={210} height={210} />
            </div>
            <div className="nx-code-box" style={{ fontSize: 11.5 }}>{totpSetup.provisioningUri}</div>
            {!emailDelivered && devEmailToken ? (
              <div className="nx-banner" style={{ fontSize: 12 }}>
                SMTP is not configured (non-prod). Open{' '}
                <Link to={`/verify-email?token=${encodeURIComponent(devEmailToken)}`}>
                  Verify Email Link
                </Link>{' '}
                after saving your recovery codes.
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

        {step === 'recovery-codes' && recoveryCodes ? (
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
            {emailDelivered ? (
              <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)' }}>
                Check your inbox and click the verification link sent to <strong className="mono">{email}</strong> before signing in.
              </div>
            ) : devEmailToken ? (
              <Link
                to={`/verify-email?token=${encodeURIComponent(devEmailToken)}`}
                className="nx-btn nx-btn-primary"
                style={{ textAlign: 'center' }}
              >
                Verify Email Now (Non-Prod)
              </Link>
            ) : null}
            <Link to="/login" className="nx-btn" style={{ textAlign: 'center' }}>
              Go to Sign In
            </Link>
          </div>
        ) : null}

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--nx-border)', fontSize: 13, color: 'var(--nx-text-secondary)' }}>
          Already have an account? <Link to="/login">Sign In</Link>
        </div>
      </div>
    </div>
  );
}
