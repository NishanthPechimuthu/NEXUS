import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { ErrorState, LoadingState } from '../components/States.jsx';
import { DeviceHealthIndicator, LastSeen } from '../components/DeviceIndicators.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { TOTPChallenge } from '../components/TOTPChallenge.jsx';

export function DevicesPage() {
  const { activeOrg } = useAuth();
  const canManage = ['Owner', 'Admin'].includes(activeOrg?.role);

  const [devices, setDevices] = useState([]);
  const [environments, setEnvironments] = useState([]);
  const [search, setSearch] = useState('');
  const [envFilter, setEnvFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [environmentId, setEnvironmentId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pairingResult, setPairingResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [totpOpen, setTotpOpen] = useState(false);
  const [totpError, setTotpError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (envFilter) qs.set('environmentId', envFilter);
      if (stateFilter) qs.set('pairingState', stateFilter);
      const [devRes, envRes] = await Promise.all([
        apiFetch(`/api/devices?${qs.toString()}`),
        apiFetch('/api/environments?limit=100'),
      ]);
      setDevices(devRes.devices || []);
      const envs = envRes.environments || [];
      setEnvironments(envs);
      if (!environmentId && envs.length > 0) setEnvironmentId(envs[0].id);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, envFilter, stateFilter, environmentId]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, [load]);

  const handleAddDevice = async (e) => {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const tags = tagsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const data = await apiFetch('/api/devices', {
        method: 'POST',
        body: { name, environmentId, tags },
      });
      setPairingResult({
        device: data.device,
        ...data.pairing,
      });
      setName('');
      setTagsText('');
      setShowAdd(false);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCopyToken = async () => {
    if (!pairingResult?.token) return;
    await navigator.clipboard.writeText(pairingResult.token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDeleteWithTotp = async (totpCode, clearInput) => {
    if (!pendingDelete) return;
    setBusy(true);
    setTotpError('');
    try {
      await apiFetch(`/api/devices/${encodeURIComponent(pendingDelete.deviceId)}`, {
        method: 'DELETE',
        headers: { 'X-TOTP-Code': totpCode },
      });
      clearInput();
      setTotpOpen(false);
      setPendingDelete(null);
      await load();
    } catch (err) {
      setTotpError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="nx-page-header">
        <div>
          <h1 className="nx-page-title">Devices</h1>
          <p className="nx-page-subtitle">
            Pair Ubuntu/Debian Linux VMs using one-time tokens and monitor heartbeat health.
          </p>
        </div>
        {canManage ? (
          <button type="button" className="nx-btn nx-btn-primary" onClick={() => setShowAdd(true)}>
            <Plus size={16} aria-hidden="true" />
            <span>Add Device</span>
          </button>
        ) : null}
      </div>

      <div className="nx-panel">
        <div className="nx-toolbar" style={{ marginBottom: 14 }}>
          <input
            className="nx-input"
            style={{ maxWidth: 260 }}
            placeholder="Search name, ID, tag…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search devices"
          />
          <select
            className="nx-select"
            style={{ maxWidth: 200 }}
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value)}
            aria-label="Filter by environment"
          >
            <option value="">All environments</option>
            {environments.map((env) => (
              <option key={env.id} value={env.id}>{env.name}</option>
            ))}
          </select>
          <select
            className="nx-select"
            style={{ maxWidth: 180 }}
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            aria-label="Filter by pairing state"
          >
            <option value="">All pairing states</option>
            <option value="pending">Pending</option>
            <option value="paired">Paired</option>
            <option value="expired">Expired</option>
            <option value="revoked">Revoked</option>
          </select>
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <DataTable
            rowKey="deviceId"
            columns={[
              {
                key: 'name',
                header: 'Device / ID',
                render: (d) => (
                  <Link to={`/devices/${d.deviceId}`} style={{ fontWeight: 600 }}>
                    {d.name}
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--nx-text-secondary)', fontWeight: 400 }}>
                      {d.deviceId}
                    </div>
                  </Link>
                ),
              },
              {
                key: 'environment',
                header: 'Environment',
                render: (d) => d.environment?.name || '—',
              },
              {
                key: 'status',
                header: 'Health',
                render: (d) => (
                  <DeviceHealthIndicator status={d.status} connectivity={d.connectivity} reason={d.statusReason} />
                ),
              },
              {
                key: 'pairingState',
                header: 'Pairing',
                render: (d) => <StatusBadge status={d.pairingState} label={d.pairingState} />,
              },
              {
                key: 'os',
                header: 'OS / Agent',
                render: (d) =>
                  d.osName ? (
                    <span className="mono" style={{ fontSize: 12 }}>
                      {d.osName} {d.osVersion} · v{d.agentVersion || '?'}
                    </span>
                  ) : (
                    '—'
                  ),
              },
              {
                key: 'cpu',
                header: 'CPU / Mem',
                render: (d) => (
                  <span className="mono" style={{ fontSize: 12.5 }}>
                    {d.latestSummary?.cpuPercent ?? '—'}% / {d.latestSummary?.memoryPercent ?? '—'}%
                  </span>
                ),
              },
              {
                key: 'lastHeartbeatAt',
                header: 'Last Heartbeat',
                render: (d) => <LastSeen timestamp={d.lastHeartbeatAt} ageSeconds={d.heartbeatAgeSeconds} />,
              },
              ...(canManage
                ? [
                    {
                      key: 'actions',
                      header: 'Actions',
                      render: (d) => (
                        <button
                          type="button"
                          className="nx-btn nx-btn-sm nx-btn-danger"
                          onClick={() => setPendingDelete({ ...d, confirmStep: true })}
                          aria-label={`Delete device ${d.name}`}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      ),
                    },
                  ]
                : []),
            ]}
            rows={devices}
            emptyTitle="No devices registered"
            emptyMessage="Click Add Device to create a device record and generate a one-time pairing token."
          />
        )}
      </div>

      {showAdd ? (
        <div className="nx-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="add-dev-title">
          <form className="nx-modal" onSubmit={handleAddDevice}>
            <h2 id="add-dev-title" className="nx-modal-title">Add Device</h2>
            <div className="nx-field">
              <label className="nx-label" htmlFor="dev-name">Device Name</label>
              <input id="dev-name" className="nx-input" placeholder="prod-web-01" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="nx-field">
              <label className="nx-label" htmlFor="dev-env">Environment</label>
              <select id="dev-env" className="nx-select" value={environmentId} onChange={(e) => setEnvironmentId(e.target.value)} required>
                {environments.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </select>
            </div>
            <div className="nx-field">
              <label className="nx-label" htmlFor="dev-tags">Tags (comma-separated, optional)</label>
              <input id="dev-tags" className="nx-input" placeholder="nginx, eu-west, tier-1" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
            </div>
            {formError ? <div className="nx-field-error">{formError}</div> : null}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="nx-btn" onClick={() => setShowAdd(false)}>Cancel</button>
              <button type="submit" className="nx-btn nx-btn-primary" disabled={busy}>
                {busy ? 'Generating Token…' : 'Create & Generate Token'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {pairingResult ? (
        <div className="nx-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="pair-tok-title">
          <div className="nx-modal">
            <h2 id="pair-tok-title" className="nx-modal-title">One-Time Pairing Token Generated</h2>
            <div className="nx-banner" style={{ fontSize: 12.5 }}>
              Shown <strong>ONCE</strong>. Stored server-side only as a SHA-256 hash. Expires at{' '}
              <span className="mono">{new Date(pairingResult.expiresAt).toLocaleString()}</span>.
            </div>
            <div className="nx-field">
              <span className="nx-label">Device ID</span>
              <div className="nx-code-box">{pairingResult.device.deviceId}</div>
            </div>
            <div className="nx-field">
              <span className="nx-label">One-Time Pairing Token</span>
              <div className="nx-code-box">{pairingResult.token}</div>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)' }}>
              On the target Ubuntu/Debian VM, run <span className="mono">sudo nexus-agent-pair</span> and
              paste this token at the hidden prompt. It is never reused as the permanent device credential.
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="nx-btn" onClick={handleCopyToken}>
                <Copy size={14} aria-hidden="true" />
                <span>{copied ? 'Copied' : 'Copy Token'}</span>
              </button>
              <button type="button" className="nx-btn nx-btn-primary" onClick={() => setPairingResult(null)}>
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingDelete?.confirmStep)}
        title="Delete Device Permanently"
        description="Deleting permanently removes this device, its pairing tokens, monitoring configuration, metrics, service states, and incidents."
        targetSummary={pendingDelete ? `Device: ${pendingDelete.name} (${pendingDelete.deviceId})` : ''}
        confirmLabel="Continue to TOTP Step-Up"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          setPendingDelete({ ...pendingDelete, confirmStep: false });
          setTotpError('');
          setTotpOpen(true);
        }}
      />

      <TOTPChallenge
        open={totpOpen}
        targetSummary={pendingDelete ? `Delete ${pendingDelete.name} (${pendingDelete.deviceId})` : ''}
        actionLabel="Verify & Delete Device"
        busy={busy}
        error={totpError}
        onSubmit={handleDeleteWithTotp}
        onCancel={() => {
          setTotpOpen(false);
          setPendingDelete(null);
        }}
      />
    </>
  );
}
