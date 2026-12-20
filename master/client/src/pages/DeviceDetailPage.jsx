import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ErrorState, LoadingState } from '../components/States.jsx';
import { MetricCard } from '../components/MetricCard.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { AuditEventRow, CommandStatus, DeviceHealthIndicator, LastSeen } from '../components/DeviceIndicators.jsx';
import { SparkChart } from '../components/SparkChart.jsx';
import { TOTPChallenge } from '../components/TOTPChallenge.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

const TABS = [
  'Summary',
  'Metrics',
  'Services',
  'Configuration',
  'Incidents',
  'Command History',
  'Audit Trail',
];

export function DeviceDetailPage() {
  const { deviceId } = useParams();
  const navigate = useNavigate();
  const { activeOrg } = useAuth();
  const canManage = ['Owner', 'Admin'].includes(activeOrg?.role);
  const canRunCommands = canManage || (activeOrg?.role === 'Operator' && activeOrg?.canExecuteServiceCommands);

  const [tab, setTab] = useState('Summary');
  const [detail, setDetail] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [rangeMinutes, setRangeMinutes] = useState(60);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Config editing state
  const [configDraft, setConfigDraft] = useState(null);
  const [servicesInput, setServicesInput] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  // Command / sensitive action workflow
  const [pendingCmd, setPendingCmd] = useState(null);
  const [pendingAction, setPendingAction] = useState(null); // { type: 'rotate' | 'revoke' }
  const [totpOpen, setTotpOpen] = useState(false);
  const [totpError, setTotpError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [newPairingToken, setNewPairingToken] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const [det, met] = await Promise.all([
        apiFetch(`/api/devices/${encodeURIComponent(deviceId)}`),
        apiFetch(`/api/devices/${encodeURIComponent(deviceId)}/metrics?rangeMinutes=${rangeMinutes}`),
      ]);
      setDetail(det);
      setMetrics(met);
      if (det.configuration) {
        setConfigDraft({
          collectionIntervalSeconds: det.configuration.collectionIntervalSeconds,
          collectors: { ...det.configuration.collectors },
          includeIpAddresses: det.configuration.includeIpAddresses,
          nginxHealthUrl: det.configuration.nginxHealthUrl || '',
          allowServiceControl: det.configuration.allowServiceControl,
        });
        setServicesInput((det.configuration.approvedServices || []).join(', '));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [deviceId, rangeMinutes]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, [load]);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setSavingConfig(true);
    setNotice('');
    setError('');
    try {
      const approvedServices = servicesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiFetch(`/api/devices/${encodeURIComponent(deviceId)}/configuration`, {
        method: 'PUT',
        body: { ...configDraft, approvedServices },
      });
      setNotice('Monitoring configuration saved. Agent will synchronize on its next poll.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTotpSubmit = async (totpCode, clearInput) => {
    setActionBusy(true);
    setTotpError('');
    try {
      if (pendingCmd) {
        await apiFetch('/api/commands', {
          method: 'POST',
          headers: { 'X-TOTP-Code': totpCode },
          body: {
            deviceId,
            serviceName: pendingCmd.serviceName,
            operation: pendingCmd.operation,
            confirmed: true,
          },
        });
        setNotice(
          `Command "${pendingCmd.operation} ${pendingCmd.serviceName}" dispatched. Awaiting verified result from Agent.`
        );
        setPendingCmd(null);
      } else if (pendingAction?.type === 'rotate') {
        const res = await apiFetch(`/api/devices/${encodeURIComponent(deviceId)}/rotate-credential`, {
          method: 'POST',
          headers: { 'X-TOTP-Code': totpCode },
        });
        setNewPairingToken(res.pairing);
        setNotice(res.message);
        setPendingAction(null);
      } else if (pendingAction?.type === 'revoke') {
        const res = await apiFetch(`/api/devices/${encodeURIComponent(deviceId)}/revoke`, {
          method: 'POST',
          headers: { 'X-TOTP-Code': totpCode },
          body: { reason: 'Revoked via console' },
        });
        setNotice(res.message);
        setPendingAction(null);
      } else if (pendingAction?.type === 'delete') {
        await apiFetch(`/api/devices/${encodeURIComponent(deviceId)}`, {
          method: 'DELETE',
          headers: { 'X-TOTP-Code': totpCode },
        });
        clearInput();
        setTotpOpen(false);
        navigate('/devices');
        return;
      }
      clearInput();
      setTotpOpen(false);
      await load();
    } catch (err) {
      setTotpError(err.message);
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) return <LoadingState label="Loading device details…" />;
  if (error && !detail) return <ErrorState message={error} onRetry={load} />;
  if (!detail) return null;

  const { device, configuration, services = [], incidents = [], commands = [], audit = [] } = detail;
  const s = device.latestSummary || {};
  const isSimulated = device.dataSource === 'SIMULATED';

  return (
    <>
      <div>
        <div className="nx-breadcrumbs">
          <Link to="/devices">Devices</Link>
          <span>/</span>
          <span className="mono">{device.deviceId}</span>
        </div>

        <div className="nx-page-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="nx-page-title">{device.name}</h1>
              <DeviceHealthIndicator status={device.status} connectivity={device.connectivity} reason={device.statusReason} />
              {isSimulated ? <StatusBadge status="simulated" label="SIMULATED" /> : null}
            </div>
            <p className="nx-page-subtitle mono">
              {device.hostname} · {device.deviceId} · {device.environment?.name || 'No env'} ·{' '}
              {device.osName ? `${device.osName} ${device.osVersion}` : 'OS unknown'} · Agent v{device.agentVersion || '?'}
            </p>
          </div>

          <div className="nx-toolbar">
            <button type="button" className="nx-btn nx-btn-sm" onClick={load}>
              <RefreshCw size={14} aria-hidden="true" />
              <span>Refresh</span>
            </button>
            {canManage && device.pairingState === 'paired' ? (
              <button
                type="button"
                className="nx-btn nx-btn-sm"
                onClick={() => setPendingAction({ type: 'rotate', confirmStep: true })}
              >
                Rotate Credential
              </button>
            ) : null}
            {canManage && device.pairingState !== 'revoked' ? (
              <button
                type="button"
                className="nx-btn nx-btn-sm nx-btn-danger"
                onClick={() => setPendingAction({ type: 'revoke', confirmStep: true })}
              >
                <ShieldAlert size={14} aria-hidden="true" />
                <span>Revoke Device</span>
              </button>
            ) : null}
            {canManage ? (
              <button
                type="button"
                className="nx-btn nx-btn-sm nx-btn-danger"
                onClick={() => setPendingAction({ type: 'delete', confirmStep: true })}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Delete Device</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {device.statusReason ? (
        <div className="nx-banner" role="status">{device.statusReason}</div>
      ) : null}

      {notice ? <div className="nx-banner nx-banner-info" role="status">{notice}</div> : null}
      {error ? <div className="nx-banner nx-banner-critical" role="alert">{error}</div> : null}

      {newPairingToken ? (
        <div className="nx-panel">
          <h2 className="nx-section-title">Rotation One-Time Pairing Token (Shown Once)</h2>
          <div className="nx-code-box">{newPairingToken.token}</div>
          <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)', marginTop: 6 }}>
            Expires {new Date(newPairingToken.expiresAt).toLocaleString()} · Run <span className="mono">sudo nexus-agent-pair</span> on the VM.
          </div>
        </div>
      ) : null}

      <div className="nx-tabs" role="tablist" aria-label="Device Sections">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={`nx-tab ${tab === t ? 'active' : ''}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'Summary' ? (
        <>
          <div className="nx-card-grid">
            <MetricCard label="CPU Usage" value={s.cpuPercent} unit="%" meta="Latest sample" />
            <MetricCard label="Memory Usage" value={s.memoryPercent} unit="%" meta="Latest sample" />
            <MetricCard label="Disk Usage" value={s.diskPercent} unit="%" meta="Highest enabled mount" />
            <MetricCard label="Load Avg (1m)" value={s.loadAvg1m} meta="System load" />
            <MetricCard label="Nginx Health" value={s.nginxStatus || 'Disabled / Unknown'} meta="Opt-in local probe" />
            <MetricCard
              label="Last Heartbeat"
              value={device.heartbeatAgeSeconds !== null ? `${device.heartbeatAgeSeconds}s` : 'Never'}
              meta={device.wsConnected ? 'WebSocket connected' : 'HTTPS polling'}
            />
          </div>

          <div className="nx-grid-2">
            <section className="nx-panel">
              <h2 className="nx-section-title">Device Identity</h2>
              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '8px 12px', fontSize: 13 }}>
                <span style={{ color: 'var(--nx-text-secondary)' }}>Device ID</span><span className="mono">{device.deviceId}</span>
                <span style={{ color: 'var(--nx-text-secondary)' }}>Pairing State</span><StatusBadge status={device.pairingState} label={device.pairingState} />
                <span style={{ color: 'var(--nx-text-secondary)' }}>Primary IP</span><span className="mono">{device.primaryIp || '—'}</span>
                <span style={{ color: 'var(--nx-text-secondary)' }}>Architecture</span><span className="mono">{device.arch || '—'}</span>
                <span style={{ color: 'var(--nx-text-secondary)' }}>Credential Ver</span><span className="mono">v{device.credentialVersion}</span>
                <span style={{ color: 'var(--nx-text-secondary)' }}>Tags</span><span>{(device.tags || []).join(', ') || 'None'}</span>
                <span style={{ color: 'var(--nx-text-secondary)' }}>Last Heartbeat</span><LastSeen timestamp={device.lastHeartbeatAt} ageSeconds={device.heartbeatAgeSeconds} />
              </div>
            </section>

            <section className="nx-panel">
              <h2 className="nx-section-title">Enabled Collectors</h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {Object.entries(configuration?.collectors || {}).map(([name, enabled]) => (
                  <StatusBadge
                    key={name}
                    status={enabled ? 'active' : 'inactive'}
                    label={`${name}: ${enabled ? 'ON' : 'OFF'}`}
                  />
                ))}
              </div>
              <div style={{ marginTop: 12, fontSize: 12.5, color: 'var(--nx-text-secondary)' }}>
                Collection interval: <span className="mono">{configuration?.collectionIntervalSeconds ?? 30}s</span> ·
                Service control: <span className="mono">{configuration?.allowServiceControl ? 'Enabled' : 'Disabled'}</span>
              </div>
            </section>
          </div>

          <section className="nx-panel">
            <h2 className="nx-section-title">Recent Agent Requests (IP &amp; Protocol)</h2>
            <DataTable
              rowKey="_id"
              columns={[
                {
                  key: 'timestamp',
                  header: 'Time',
                  render: (r) => <span className="mono" style={{ fontSize: 12 }}>{new Date(r.timestamp).toLocaleString()}</span>,
                },
                {
                  key: 'protocol',
                  header: 'Protocol',
                  render: (r) => <span className="nx-badge nx-badge-info mono">{r.protocol}</span>,
                },
                {
                  key: 'method',
                  header: 'Method',
                  render: (r) => <span className="mono">{r.method}</span>,
                },
                {
                  key: 'path',
                  header: 'Endpoint',
                  render: (r) => <span className="mono">{r.path}</span>,
                },
                {
                  key: 'remoteIp',
                  header: 'Source IP',
                  render: (r) => <span className="mono">{r.remoteIp || '—'}</span>,
                },
              ]}
              rows={device.recentRequests || []}
              emptyTitle="No agent requests recorded yet"
              emptyMessage="Requests appear here as the Agent connects via HTTPS or WebSocket."
            />
          </section>
        </>
      ) : null}

      {tab === 'Metrics' ? (
        <section className="nx-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <h2 className="nx-section-title" style={{ margin: 0 }}>Telemetry History ({metrics?.dataSource || device.dataSource})</h2>
            <select
              aria-label="Metric time range"
              className="nx-select"
              style={{ maxWidth: 160 }}
              value={rangeMinutes}
              onChange={(e) => setRangeMinutes(Number(e.target.value))}
            >
              <option value={60}>Last 60 minutes</option>
              <option value={360}>Last 6 hours</option>
              <option value={1440}>Last 24 hours</option>
              <option value={10080}>Last 7 days</option>
            </select>
          </div>

          <div className="nx-grid-2">
            <SparkChart
              title="CPU Utilization"
              unit="%"
              data={metrics?.samples || []}
              valueKey={(smp) => smp.cpu?.usagePercent}
              rangeLabel={`Last ${rangeMinutes}m`}
              lastUpdatedAt={metrics?.lastUpdatedAt}
            />
            <SparkChart
              title="Memory Utilization"
              unit="%"
              color="var(--nx-info)"
              data={metrics?.samples || []}
              valueKey={(smp) => smp.memory?.usagePercent}
              rangeLabel={`Last ${rangeMinutes}m`}
              lastUpdatedAt={metrics?.lastUpdatedAt}
            />
            <SparkChart
              title="Root / Max Disk Utilization"
              unit="%"
              color="var(--nx-success)"
              data={metrics?.samples || []}
              valueKey={(smp) =>
                smp.disk?.filesystems?.length
                  ? Math.max(...smp.disk.filesystems.map((f) => f.usagePercent))
                  : null
              }
              rangeLabel={`Last ${rangeMinutes}m`}
              lastUpdatedAt={metrics?.lastUpdatedAt}
            />
            <SparkChart
              title="Load Average (1m)"
              unit=""
              maxValue={null}
              color="var(--nx-warning)"
              data={metrics?.samples || []}
              valueKey={(smp) => smp.uptime?.loadAvg1m}
              rangeLabel={`Last ${rangeMinutes}m`}
              lastUpdatedAt={metrics?.lastUpdatedAt}
            />
          </div>
        </section>
      ) : null}

      {tab === 'Services' ? (
        <section className="nx-panel">
          <h2 className="nx-section-title">Approved systemd Services</h2>
          {isSimulated ? (
            <div className="nx-banner" style={{ marginBottom: 12 }}>
              Real service operations are disabled on SIMULATED demo devices.
            </div>
          ) : null}
          <DataTable
            rowKey="serviceName"
            columns={[
              { key: 'serviceName', header: 'Service', render: (sv) => <span className="mono">{sv.serviceName}</span> },
              { key: 'activeState', header: 'State', render: (sv) => <StatusBadge status={sv.activeState} label={sv.activeState} /> },
              { key: 'subState', header: 'Sub-State', render: (sv) => <span className="mono">{sv.subState}</span> },
              { key: 'pid', header: 'PID', render: (sv) => <span className="mono">{sv.pid ?? '—'}</span> },
              { key: 'observedAt', header: 'Observed', render: (sv) => <LastSeen timestamp={sv.observedAt} /> },
              ...(canRunCommands && !isSimulated
                ? [
                    {
                      key: 'actions',
                      header: 'Permitted Operations (TOTP Step-Up)',
                      render: (sv) => (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {['status', 'start', 'stop', 'restart'].map((op) => (
                            <button
                              key={op}
                              type="button"
                              className={`nx-btn nx-btn-sm ${op === 'stop' || op === 'restart' ? 'nx-btn-danger' : ''}`}
                              disabled={op !== 'status' && !configuration?.allowServiceControl}
                              onClick={() => setPendingCmd({ serviceName: sv.serviceName, operation: op, confirmStep: true })}
                            >
                              {op}
                            </button>
                          ))}
                        </div>
                      ),
                    },
                  ]
                : []),
            ]}
            rows={services}
            emptyTitle="No services reported yet"
            emptyMessage="Enable the systemd collector and add approved service names in the Configuration tab."
          />
        </section>
      ) : null}

      {tab === 'Configuration' && configDraft ? (
        <section className="nx-panel">
          <h2 className="nx-section-title">Monitoring Configuration</h2>
          <form className="nx-form" onSubmit={handleSaveConfig} style={{ maxWidth: 680 }}>
            <div className="nx-field">
              <label className="nx-label" htmlFor="cfg-interval">Collection Interval (10–300 seconds)</label>
              <input
                id="cfg-interval"
                type="number"
                min={10}
                max={300}
                className="nx-input mono"
                value={configDraft.collectionIntervalSeconds}
                disabled={!canManage}
                onChange={(e) => setConfigDraft({ ...configDraft, collectionIntervalSeconds: Number(e.target.value) })}
              />
            </div>

            <div className="nx-field">
              <span className="nx-label">Enabled Collectors (disabled modules are not collected or transmitted)</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, paddingTop: 4 }}>
                {Object.keys(configDraft.collectors).map((key) => (
                  <label key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: canManage ? 'pointer' : 'default' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(configDraft.collectors[key])}
                      disabled={!canManage}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          collectors: { ...configDraft.collectors, [key]: e.target.checked },
                        })
                      }
                    />
                    <span className="mono">{key}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="nx-field">
              <label className="nx-label" htmlFor="cfg-services">Approved systemd Services (comma-separated allowlist)</label>
              <input
                id="cfg-services"
                className="nx-input mono"
                placeholder="nginx, redis-server, postgresql"
                value={servicesInput}
                disabled={!canManage}
                onChange={(e) => setServicesInput(e.target.value)}
              />
            </div>

            <div className="nx-field">
              <label className="nx-label" htmlFor="cfg-nginx">Local Nginx Health URL (loopback only)</label>
              <input
                id="cfg-nginx"
                className="nx-input mono"
                placeholder="http://127.0.0.1/nginx-health"
                value={configDraft.nginxHealthUrl}
                disabled={!canManage}
                onChange={(e) => setConfigDraft({ ...configDraft, nginxHealthUrl: e.target.value })}
              />
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={Boolean(configDraft.includeIpAddresses)}
                disabled={!canManage}
                onChange={(e) => setConfigDraft({ ...configDraft, includeIpAddresses: e.target.checked })}
              />
              <span>Include interface IPv4 addresses in network telemetry</span>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={Boolean(configDraft.allowServiceControl)}
                disabled={!canManage}
                onChange={(e) => setConfigDraft({ ...configDraft, allowServiceControl: e.target.checked })}
              />
              <span>Allow start / stop / restart operations on approved systemd services (requires TOTP step-up)</span>
            </label>

            {canManage ? (
              <div>
                <button type="submit" className="nx-btn nx-btn-primary" disabled={savingConfig}>
                  {savingConfig ? 'Saving…' : 'Save Configuration'}
                </button>
              </div>
            ) : null}
          </form>
        </section>
      ) : null}

      {tab === 'Incidents' ? (
        <section className="nx-panel">
          <h2 className="nx-section-title">Device Incidents</h2>
          <DataTable
            columns={[
              { key: 'title', header: 'Incident' },
              { key: 'severity', header: 'Severity', render: (i) => <StatusBadge status={i.severity} label={i.severity} /> },
              { key: 'status', header: 'State', render: (i) => <StatusBadge status={i.status} label={i.status} /> },
              { key: 'createdAt', header: 'Created', render: (i) => <LastSeen timestamp={i.createdAt} /> },
            ]}
            rows={incidents}
            emptyTitle="No incidents for this device"
          />
        </section>
      ) : null}

      {tab === 'Command History' ? (
        <section className="nx-panel">
          <h2 className="nx-section-title">Command History</h2>
          <DataTable
            rowKey="commandId"
            columns={[
              { key: 'commandId', header: 'Command ID', render: (c) => <span className="mono">{c.commandId}</span> },
              { key: 'serviceName', header: 'Service', render: (c) => <span className="mono">{c.serviceName}</span> },
              { key: 'operation', header: 'Operation', render: (c) => <span className="mono">{c.operation}</span> },
              { key: 'status', header: 'Status', render: (c) => <CommandStatus status={c.status} /> },
              { key: 'exitCode', header: 'Exit', render: (c) => <span className="mono">{c.exitCode ?? '—'}</span> },
              {
                key: 'output',
                header: 'Output / Error',
                render: (c) => (
                  <span className="mono" style={{ fontSize: 12, color: c.errorReason ? 'var(--nx-critical)' : 'var(--nx-text-secondary)' }}>
                    {c.errorReason || c.output || '—'}
                  </span>
                ),
              },
              { key: 'requestedByEmail', header: 'Requested By' },
            ]}
            rows={commands}
            emptyTitle="No commands recorded"
          />
        </section>
      ) : null}

      {tab === 'Audit Trail' ? (
        <section className="nx-panel">
          <h2 className="nx-section-title">Device Audit Trail</h2>
          {audit.length === 0 ? (
            <div style={{ color: 'var(--nx-text-secondary)', fontSize: 13 }}>No audit events yet.</div>
          ) : (
            audit.map((ev) => <AuditEventRow key={ev._id} event={ev} />)
          )}
        </section>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingCmd?.confirmStep)}
        title={`Confirm ${pendingCmd?.operation?.toUpperCase()} Operation`}
        description="Verify the exact target device and approved systemd service before continuing to TOTP step-up authentication."
        targetSummary={`Device: ${device.name} (${device.deviceId})\nService: ${pendingCmd?.serviceName}\nOperation: ${pendingCmd?.operation}`}
        confirmLabel="Continue to TOTP Step-Up"
        danger={pendingCmd?.operation === 'stop' || pendingCmd?.operation === 'restart'}
        onCancel={() => setPendingCmd(null)}
        onConfirm={() => {
          setPendingCmd({ ...pendingCmd, confirmStep: false });
          setTotpError('');
          setTotpOpen(true);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingAction?.confirmStep)}
        title={
          pendingAction?.type === 'delete'
            ? 'Delete Device Permanently'
            : pendingAction?.type === 'revoke'
              ? 'Revoke Device Access'
              : 'Rotate Device Credential'
        }
        description={
          pendingAction?.type === 'delete'
            ? 'Deleting permanently removes this device, its pairing tokens, monitoring configuration, metrics, service states, and incidents from the Master.'
            : pendingAction?.type === 'revoke'
              ? 'Revoking immediately disconnects the Agent and invalidates its long-term credential and signing key.'
              : 'Rotating invalidates the current credential and issues a fresh one-time re-pairing token.'
        }
        targetSummary={`Device: ${device.name} (${device.deviceId})`}
        confirmLabel="Continue to TOTP Step-Up"
        danger={pendingAction?.type === 'revoke' || pendingAction?.type === 'delete'}
        onCancel={() => setPendingAction(null)}
        onConfirm={() => {
          setPendingAction({ ...pendingAction, confirmStep: false });
          setTotpError('');
          setTotpOpen(true);
        }}
      />

      <TOTPChallenge
        open={totpOpen}
        targetSummary={
          pendingCmd
            ? `${device.deviceId} · ${pendingCmd.operation} ${pendingCmd.serviceName}`
            : `${device.deviceId} · ${pendingAction?.type}`
        }
        busy={actionBusy}
        error={totpError}
        onSubmit={handleTotpSubmit}
        onCancel={() => {
          setTotpOpen(false);
          setPendingCmd(null);
          setPendingAction(null);
        }}
      />
    </>
  );
}
