import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { ErrorState, LoadingState } from '../components/States.jsx';
import { AuditEventRow } from '../components/DeviceIndicators.jsx';

export function AuditLogsPage() {
  const [events, setEvents] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '40' });
      if (search) qs.set('search', search);
      if (outcome) qs.set('outcome', outcome);
      const res = await apiFetch(`/api/audit?${qs.toString()}`);
      setEvents(res.events || []);
      setPagination(res.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, search, outcome]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <div className="nx-page-header">
        <div>
          <h1 className="nx-page-title">Audit Logs</h1>
          <p className="nx-page-subtitle">
            Append-only security and operations log. Secrets, passwords, and raw OTP values are never recorded.
          </p>
        </div>
      </div>

      <section className="nx-panel">
        <div className="nx-toolbar" style={{ marginBottom: 14 }}>
          <input
            className="nx-input"
            style={{ maxWidth: 280 }}
            placeholder="Filter by action, email, target ID…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            aria-label="Search audit logs"
          />
          <select
            className="nx-select"
            style={{ maxWidth: 160 }}
            value={outcome}
            onChange={(e) => { setOutcome(e.target.value); setPage(1); }}
            aria-label="Filter by outcome"
          >
            <option value="">All outcomes</option>
            <option value="success">Success</option>
            <option value="failure">Failure</option>
            <option value="denied">Denied</option>
          </select>
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : events.length === 0 ? (
          <div style={{ color: 'var(--nx-text-secondary)', fontSize: 13 }}>No audit events match your filter.</div>
        ) : (
          <>
            {events.map((ev) => <AuditEventRow key={ev._id} event={ev} />)}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
              <span style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)' }}>
                Total events: <span className="mono">{pagination.total}</span>
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="nx-btn nx-btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                <span className="mono" style={{ alignSelf: 'center', fontSize: 12.5 }}>
                  Page {pagination.page} / {pagination.pages}
                </span>
                <button type="button" className="nx-btn nx-btn-sm" disabled={page >= pagination.pages} onClick={() => setPage(page + 1)}>
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
