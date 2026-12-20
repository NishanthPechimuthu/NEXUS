import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { ErrorState, LoadingState } from '../components/States.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { LastSeen } from '../components/DeviceIndicators.jsx';

export function ServicesPage() {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await apiFetch('/api/services');
      setServices(res.services || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading monitored services…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <>
      <div className="nx-page-header">
        <div>
          <h1 className="nx-page-title">Services</h1>
          <p className="nx-page-subtitle">
            Only explicitly approved systemd services configured per device are monitored here.
          </p>
        </div>
      </div>

      <section className="nx-panel">
        <DataTable
          columns={[
            { key: 'serviceName', header: 'Service Name', render: (s) => <span className="mono">{s.serviceName}</span> },
            {
              key: 'deviceId',
              header: 'Device',
              render: (s) => <Link to={`/devices/${s.deviceId}`} className="mono">{s.deviceId}</Link>,
            },
            { key: 'activeState', header: 'State', render: (s) => <StatusBadge status={s.activeState} label={s.activeState} /> },
            { key: 'subState', header: 'Sub-State', render: (s) => <span className="mono">{s.subState}</span> },
            { key: 'pid', header: 'PID', render: (s) => <span className="mono">{s.pid ?? '—'}</span> },
            {
              key: 'dataSource',
              header: 'Source',
              render: (s) =>
                s.dataSource === 'SIMULATED' ? (
                  <StatusBadge status="simulated" label="SIMULATED" />
                ) : (
                  <span className="mono" style={{ fontSize: 12 }}>REAL</span>
                ),
            },
            { key: 'observedAt', header: 'Observed', render: (s) => <LastSeen timestamp={s.observedAt} /> },
          ]}
          rows={services}
          emptyTitle="No monitored services"
          emptyMessage="Approve systemd services in a device's Configuration tab."
        />
      </section>
    </>
  );
}
