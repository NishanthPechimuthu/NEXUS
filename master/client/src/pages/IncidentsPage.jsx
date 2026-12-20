import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ErrorState, LoadingState } from '../components/States.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { LastSeen } from '../components/DeviceIndicators.jsx';

export function IncidentsPage() {
  const { activeOrg } = useAuth();
  const canUpdate = ['Owner', 'Admin', 'Operator'].includes(activeOrg?.role);

  const [incidents, setIncidents] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await apiFetch(`/api/incidents${qs}`);
      setIncidents(res.incidents || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const updateIncident = async (id, status) => {
    try {
      await apiFetch(`/api/incidents/${id}`, { method: 'PATCH', body: { status } });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <>
      <div className="nx-page-header">
        <div>
          <h1 className="nx-page-title">Incidents</h1>
          <p className="nx-page-subtitle">Threshold, heartbeat, Nginx, and service alerts.</p>
        </div>
      </div>

      <section className="nx-panel">
        <div className="nx-toolbar" style={{ marginBottom: 14 }}>
          <select
            aria-label="Filter incidents by status"
            className="nx-select"
            style={{ maxWidth: 180 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All states</option>
            <option value="open">Open</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <DataTable
            columns={[
              { key: 'title', header: 'Incident', render: (i) => <strong>{i.title}</strong> },
              {
                key: 'deviceId',
                header: 'Device',
                render: (i) => <Link to={`/devices/${i.deviceId}`} className="mono">{i.deviceId}</Link>,
              },
              { key: 'severity', header: 'Severity', render: (i) => <StatusBadge status={i.severity} label={i.severity} /> },
              { key: 'status', header: 'State', render: (i) => <StatusBadge status={i.status} label={i.status} /> },
              { key: 'createdAt', header: 'Opened', render: (i) => <LastSeen timestamp={i.createdAt} /> },
              ...(canUpdate
                ? [
                    {
                      key: 'actions',
                      header: 'Actions',
                      render: (i) => (
                        <div style={{ display: 'flex', gap: 6 }}>
                          {i.status === 'open' ? (
                            <button type="button" className="nx-btn nx-btn-sm" onClick={() => updateIncident(i._id, 'acknowledged')}>
                              Acknowledge
                            </button>
                          ) : null}
                          {i.status !== 'resolved' ? (
                            <button type="button" className="nx-btn nx-btn-sm" onClick={() => updateIncident(i._id, 'resolved')}>
                              Resolve
                            </button>
                          ) : null}
                        </div>
                      ),
                    },
                  ]
                : []),
            ]}
            rows={incidents}
            emptyTitle="No incidents"
          />
        )}
      </section>
    </>
  );
}
