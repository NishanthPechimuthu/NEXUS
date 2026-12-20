import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { ErrorState, LoadingState } from '../components/States.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { DeviceHealthIndicator, LastSeen } from '../components/DeviceIndicators.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function MonitoringPage() {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await apiFetch('/api/devices?limit=100');
      setDevices(res.devices || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading monitoring matrix…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <>
      <div className="nx-page-header">
        <div>
          <h1 className="nx-page-title">Monitoring</h1>
          <p className="nx-page-subtitle">
            Live telemetry summary and freshness across registered nodes. Open any device to configure enabled collectors.
          </p>
        </div>
      </div>

      <section className="nx-panel">
        <DataTable
          rowKey="deviceId"
          columns={[
            {
              key: 'name',
              header: 'Device',
              render: (d) => <Link to={`/devices/${d.deviceId}`} style={{ fontWeight: 600 }}>{d.name}</Link>,
            },
            {
              key: 'status',
              header: 'Health',
              render: (d) => <DeviceHealthIndicator status={d.status} connectivity={d.connectivity} />,
            },
            { key: 'cpu', header: 'CPU (%)', render: (d) => <span className="mono">{d.latestSummary?.cpuPercent ?? '—'}</span> },
            { key: 'mem', header: 'Memory (%)', render: (d) => <span className="mono">{d.latestSummary?.memoryPercent ?? '—'}</span> },
            { key: 'disk', header: 'Disk (%)', render: (d) => <span className="mono">{d.latestSummary?.diskPercent ?? '—'}</span> },
            { key: 'load', header: 'Load 1m', render: (d) => <span className="mono">{d.latestSummary?.loadAvg1m ?? '—'}</span> },
            {
              key: 'nginx',
              header: 'Nginx',
              render: (d) =>
                d.latestSummary?.nginxStatus ? (
                  <StatusBadge status={d.latestSummary.nginxStatus} label={d.latestSummary.nginxStatus} />
                ) : (
                  <span style={{ color: 'var(--nx-text-secondary)' }}>—</span>
                ),
            },
            { key: 'lastTelemetryAt', header: 'Freshness', render: (d) => <LastSeen timestamp={d.lastTelemetryAt} /> },
          ]}
          rows={devices}
          emptyTitle="No telemetry reported"
        />
      </section>
    </>
  );
}
