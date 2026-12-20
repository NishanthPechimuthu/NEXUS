import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, CheckCircle2, Cpu, HardDrive, Server, ShieldAlert, WifiOff } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { MetricCard } from '../components/MetricCard.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { ErrorState, LoadingState } from '../components/States.jsx';
import { AuditEventRow, DeviceHealthIndicator, LastSeen } from '../components/DeviceIndicators.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function OverviewPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await apiFetch('/api/overview');
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 20_000);
    return () => clearInterval(timer);
  }, [load]);

  if (loading) return <LoadingState label="Loading fleet overview…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return null;

  const { counts, utilization, environmentBreakdown, devices, recentIncidents, recentAudit, cryptography } = data;

  return (
    <>
      <div className="nx-page-header">
        <div>
          <h1 className="nx-page-title">Overview</h1>
          <p className="nx-page-subtitle">
            Fleet health summary · Source:{' '}
            <strong className="mono">{data.dataSource}</strong> · Updated{' '}
            <span className="mono">{new Date(data.generatedAt).toLocaleTimeString()}</span>
          </p>
        </div>
        <Link to="/devices" className="nx-btn nx-btn-primary">
          Manage Devices
        </Link>
      </div>

      <div className="nx-card-grid">
        <MetricCard label="Total Registered" value={counts.totalDevices} icon={Server} meta={`${counts.pending} pending pairing`} />
        <MetricCard label="Online" value={counts.online} tone="success" icon={CheckCircle2} meta="Recent authenticated heartbeat" />
        <MetricCard label="Offline" value={counts.offline} tone={counts.offline > 0 ? 'critical' : 'default'} icon={WifiOff} meta="Heartbeat exceeded timeout" />
        <MetricCard label="Warnings / Critical" value={counts.warning + counts.critical} tone={counts.critical > 0 ? 'critical' : counts.warning > 0 ? 'warning' : 'default'} icon={AlertTriangle} meta={`${counts.warning} warn · ${counts.critical} crit`} />
        <MetricCard label="Avg CPU" value={utilization.avgCpuPercent} unit="%" icon={Cpu} meta={`${utilization.reportingDevices} reporting node(s)`} />
        <MetricCard label="Avg Memory" value={utilization.avgMemoryPercent} unit="%" icon={Activity} meta="Across reporting nodes" />
        <MetricCard label="Avg Disk" value={utilization.avgDiskPercent} unit="%" icon={HardDrive} meta="Max mount per node" />
        <MetricCard label="Open Incidents" value={counts.openIncidents} tone={counts.openIncidents > 0 ? 'warning' : 'default'} icon={ShieldAlert} meta={`${counts.degradedServices} failed service(s)`} />
      </div>

      <div className="nx-banner nx-banner-info" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div>
          <strong>Transport Security:</strong> {cryptography?.status?.label || 'TLS 1.3'}
        </div>
        <Link to="/settings" style={{ fontSize: 12.5 }}>View cryptography evidence →</Link>
      </div>

      <div className="nx-grid-2">
        <section className="nx-panel">
          <h2 className="nx-section-title">Environment Breakdown</h2>
          <DataTable
            columns={[
              { key: 'name', header: 'Environment', render: (r) => <strong>{r.name}</strong> },
              { key: 'tier', header: 'Tier', render: (r) => <span className="mono">{r.tier}</span> },
              { key: 'total', header: 'Devices' },
              { key: 'online', header: 'Online' },
              {
                key: 'alerts',
                header: 'Alerts',
                render: (r) => (r.alerts > 0 ? <StatusBadge status="warning" label={String(r.alerts)} /> : '0'),
              },
            ]}
            rows={environmentBreakdown}
            emptyTitle="No environments yet"
          />
        </section>

        <section className="nx-panel">
          <h2 className="nx-section-title">Recent Incidents</h2>
          {recentIncidents.length === 0 ? (
            <div style={{ color: 'var(--nx-text-secondary)', fontSize: 13 }}>No open incidents.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recentIncidents.map((inc) => (
                <div key={inc._id} className="nx-subpanel" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 500 }}>{inc.title}</div>
                    <div className="mono" style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
                      {inc.deviceId} · {new Date(inc.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <StatusBadge status={inc.severity} label={inc.severity} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="nx-panel">
        <h2 className="nx-section-title">Devices &amp; Heartbeats</h2>
        <DataTable
          rowKey="deviceId"
          columns={[
            {
              key: 'name',
              header: 'Device',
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
              key: 'status',
              header: 'Status',
              render: (d) => <DeviceHealthIndicator status={d.status} connectivity={d.connectivity} />,
            },
            {
              key: 'dataSource',
              header: 'Source',
              render: (d) =>
                d.dataSource === 'SIMULATED' ? (
                  <StatusBadge status="simulated" label="SIMULATED" />
                ) : (
                  <span className="mono" style={{ fontSize: 12 }}>REAL</span>
                ),
            },
            {
              key: 'cpuPercent',
              header: 'CPU',
              render: (d) => <span className="mono">{d.cpuPercent !== null ? `${d.cpuPercent}%` : '—'}</span>,
            },
            {
              key: 'memoryPercent',
              header: 'Memory',
              render: (d) => <span className="mono">{d.memoryPercent !== null ? `${d.memoryPercent}%` : '—'}</span>,
            },
            {
              key: 'diskPercent',
              header: 'Disk',
              render: (d) => <span className="mono">{d.diskPercent !== null ? `${d.diskPercent}%` : '—'}</span>,
            },
            {
              key: 'lastHeartbeatAt',
              header: 'Last Heartbeat',
              render: (d) => <LastSeen timestamp={d.lastHeartbeatAt} ageSeconds={d.heartbeatAgeSeconds} />,
            },
          ]}
          rows={devices}
          emptyTitle="No devices registered"
          emptyMessage="Add a Linux VM from the Devices page to generate a one-time pairing token."
        />
      </section>

      <section className="nx-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h2 className="nx-section-title" style={{ margin: 0 }}>Recent Administrative Activity</h2>
          <Link to="/audit" style={{ fontSize: 12.5 }}>Full audit trail →</Link>
        </div>
        {recentAudit.length === 0 ? (
          <div style={{ color: 'var(--nx-text-secondary)', fontSize: 13 }}>No audit events recorded yet.</div>
        ) : (
          recentAudit.map((ev) => <AuditEventRow key={ev._id} event={ev} />)
        )}
      </section>
    </>
  );
}
