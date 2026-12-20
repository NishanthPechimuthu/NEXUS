import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { ErrorState, LoadingState } from '../components/States.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function SettingsPage() {
  const [orgData, setOrgData] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [orgRes, sessRes] = await Promise.all([
        apiFetch('/api/organizations/current'),
        apiFetch('/api/auth/sessions'),
      ]);
      setOrgData(orgRes);
      setSessions(sessRes.sessions || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const revokeSession = async (id) => {
    try {
      await apiFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) return <LoadingState label="Loading settings…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!orgData) return null;

  const cryptoInfo = orgData.cryptography;

  return (
    <>
      <div className="nx-page-header">
        <div>
          <h1 className="nx-page-title">Settings</h1>
          <p className="nx-page-subtitle">Organization members, active sessions, and cryptographic transport status.</p>
        </div>
      </div>

      <section className="nx-panel">
        <h2 className="nx-section-title">Cryptography &amp; Post-Quantum Readiness (ML-KEM)</h2>
        <div className="nx-grid-2">
          <div className="nx-subpanel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong>Active Transport</strong>
              <StatusBadge
                status={cryptoInfo?.status?.pqHybridActive ? 'active' : 'warning'}
                label={cryptoInfo?.status?.pqHybridActive ? 'PQ Hybrid Active' : 'PQ Hybrid Not Verified'}
              />
            </div>
            <div className="mono" style={{ fontSize: 12.5 }}>{cryptoInfo?.status?.activeTransport}</div>
            <p style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)', marginBottom: 0 }}>
              {cryptoInfo?.status?.reason}
            </p>
          </div>
          <div className="nx-subpanel" style={{ fontSize: 12.5, display: 'grid', gridTemplateColumns: '170px 1fr', gap: '6px 10px' }}>
            <span style={{ color: 'var(--nx-text-secondary)' }}>Target Standard</span><span className="mono">{cryptoInfo?.standard}</span>
            <span style={{ color: 'var(--nx-text-secondary)' }}>Target Profile</span><span className="mono">{cryptoInfo?.targetProfile}</span>
            <span style={{ color: 'var(--nx-text-secondary)' }}>Preferred Group</span><span className="mono">{cryptoInfo?.preferredHybridGroup}</span>
            <span style={{ color: 'var(--nx-text-secondary)' }}>Node.js Runtime</span><span className="mono">{cryptoInfo?.runtime?.nodeVersion}</span>
            <span style={{ color: 'var(--nx-text-secondary)' }}>Bundled OpenSSL</span><span className="mono">{cryptoInfo?.runtime?.bundledOpenSsl}</span>
            <span style={{ color: 'var(--nx-text-secondary)' }}>OpenSSL ML-KEM-768</span>
            <span className="mono">{cryptoInfo?.runtime?.systemOpenSslKemProbe?.hasMlKem768 ? 'Present' : 'Not detected'}</span>
          </div>
        </div>
      </section>

      <section className="nx-panel">
        <h2 className="nx-section-title">Organization Members</h2>
        <DataTable
          columns={[
            { key: 'name', header: 'Name' },
            { key: 'email', header: 'Email', render: (m) => <span className="mono">{m.email}</span> },
            { key: 'role', header: 'Role', render: (m) => <span className="nx-badge nx-badge-info">{m.role}</span> },
            {
              key: 'totpEnabled',
              header: 'TOTP',
              render: (m) => <StatusBadge status={m.totpEnabled ? 'active' : 'critical'} label={m.totpEnabled ? 'Enrolled' : 'Missing'} />,
            },
            {
              key: 'canExecuteServiceCommands',
              header: 'Service Control',
              render: (m) => (m.canExecuteServiceCommands || ['Owner', 'Admin'].includes(m.role) ? 'Permitted (w/ Step-Up)' : 'Read-Only'),
            },
          ]}
          rows={orgData.members || []}
          emptyTitle="No members"
        />
      </section>

      <section className="nx-panel">
        <h2 className="nx-section-title">Your Active Sessions</h2>
        <DataTable
          columns={[
            { key: 'userAgent', header: 'Client', render: (s) => s.userAgent || 'Browser session' },
            { key: 'ipAddress', header: 'IP', render: (s) => <span className="mono">{s.ipAddress || '—'}</span> },
            { key: 'lastUsedAt', header: 'Last Used', render: (s) => new Date(s.lastUsedAt).toLocaleString() },
            {
              key: 'isCurrent',
              header: 'State',
              render: (s) => (s.isCurrent ? <StatusBadge status="active" label="Current" /> : 'Active'),
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (s) =>
                s.isCurrent ? (
                  '—'
                ) : (
                  <button type="button" className="nx-btn nx-btn-sm nx-btn-danger" onClick={() => revokeSession(s.id)}>
                    Revoke
                  </button>
                ),
            },
          ]}
          rows={sessions}
          emptyTitle="No active sessions"
        />
      </section>
    </>
  );
}
