import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { ErrorState, LoadingState } from '../components/States.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { CommandStatus, LastSeen } from '../components/DeviceIndicators.jsx';

export function CommandsPage() {
  const [commands, setCommands] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await apiFetch(`/api/commands${qs}`);
      setCommands(res.commands || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <div className="nx-page-header">
        <div>
          <h1 className="nx-page-title">Commands</h1>
          <p className="nx-page-subtitle">
            History of authenticated systemd operations (<span className="mono">status</span>,{' '}
            <span className="mono">start</span>, <span className="mono">stop</span>,{' '}
            <span className="mono">restart</span>). Arbitrary shell execution is disabled by design.
          </p>
        </div>
      </div>

      <section className="nx-panel">
        <div className="nx-toolbar" style={{ marginBottom: 14 }}>
          <select
            aria-label="Filter by command status"
            className="nx-select"
            style={{ maxWidth: 200 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="queued">Queued</option>
            <option value="delivered">Delivered</option>
            <option value="executing">Executing</option>
            <option value="succeeded">Succeeded</option>
            <option value="failed">Failed</option>
            <option value="expired">Expired</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <DataTable
            rowKey="commandId"
            columns={[
              { key: 'commandId', header: 'Command ID', render: (c) => <span className="mono">{c.commandId}</span> },
              {
                key: 'deviceId',
                header: 'Device',
                render: (c) => <Link to={`/devices/${c.deviceId}`} className="mono">{c.deviceId}</Link>,
              },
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
              { key: 'requestedByEmail', header: 'Requester' },
              { key: 'createdAt', header: 'Created', render: (c) => <LastSeen timestamp={c.createdAt} /> },
            ]}
            rows={commands}
            emptyTitle="No commands recorded"
            emptyMessage="Trigger approved systemd operations from a real device's Services tab."
          />
        )}
      </section>
    </>
  );
}
