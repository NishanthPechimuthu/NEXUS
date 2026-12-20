import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { ErrorState, LoadingState } from '../components/States.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function EnvironmentsPage() {
  const { activeOrg } = useAuth();
  const canManage = ['Owner', 'Admin'].includes(activeOrg?.role);

  const [environments, setEnvironments] = useState([]);
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [tier, setTier] = useState('production');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (tierFilter) qs.set('tier', tierFilter);
      const data = await apiFetch(`/api/environments?${qs.toString()}`);
      setEnvironments(data.environments || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, tierFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      await apiFetch('/api/environments', {
        method: 'POST',
        body: { name, tier, description },
      });
      setName('');
      setDescription('');
      setShowCreate(false);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setBusy(true);
    try {
      await apiFetch(`/api/environments/${pendingDelete.id}`, { method: 'DELETE' });
      setPendingDelete(null);
      await load();
    } catch (err) {
      setError(err.message);
      setPendingDelete(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="nx-page-header">
        <div>
          <h1 className="nx-page-title">Environments</h1>
          <p className="nx-page-subtitle">Organize monitored Linux VMs into logical lifecycle tiers.</p>
        </div>
        {canManage ? (
          <button type="button" className="nx-btn nx-btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={16} aria-hidden="true" />
            <span>Add Environment</span>
          </button>
        ) : null}
      </div>

      <div className="nx-panel">
        <div className="nx-toolbar" style={{ marginBottom: 14 }}>
          <input
            className="nx-input"
            style={{ maxWidth: 280 }}
            placeholder="Search environments…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search environments"
          />
          <select
            className="nx-select"
            style={{ maxWidth: 180 }}
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            aria-label="Filter by tier"
          >
            <option value="">All tiers</option>
            <option value="development">Development</option>
            <option value="testing">Testing</option>
            <option value="staging">Staging</option>
            <option value="production">Production</option>
            <option value="sandbox">Sandbox</option>
            <option value="custom">Custom</option>
          </select>
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <DataTable
            columns={[
              { key: 'name', header: 'Name', render: (e) => <strong>{e.name}</strong> },
              { key: 'tier', header: 'Tier', render: (e) => <span className="mono">{e.tier}</span> },
              { key: 'description', header: 'Description', render: (e) => e.description || '—' },
              { key: 'deviceCount', header: 'Devices', render: (e) => <span className="mono">{e.deviceCount}</span> },
              {
                key: 'dataSource',
                header: 'Source',
                render: (e) =>
                  e.dataSource === 'SIMULATED' ? (
                    <StatusBadge status="simulated" label="SIMULATED" />
                  ) : (
                    <span className="mono" style={{ fontSize: 12 }}>REAL</span>
                  ),
              },
              ...(canManage
                ? [
                    {
                      key: 'actions',
                      header: 'Actions',
                      render: (e) => (
                        <button
                          type="button"
                          className="nx-btn nx-btn-sm nx-btn-danger"
                          onClick={() => setPendingDelete(e)}
                          aria-label={`Delete environment ${e.name}`}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      ),
                    },
                  ]
                : []),
            ]}
            rows={environments}
            emptyTitle="No environments found"
          />
        )}
      </div>

      {showCreate ? (
        <div className="nx-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-env-title">
          <form className="nx-modal" onSubmit={handleCreate}>
            <h2 id="new-env-title" className="nx-modal-title">Create Environment</h2>
            <div className="nx-field">
              <label className="nx-label" htmlFor="env-name">Name</label>
              <input id="env-name" className="nx-input" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="nx-field">
              <label className="nx-label" htmlFor="env-tier">Tier</label>
              <select id="env-tier" className="nx-select" value={tier} onChange={(e) => setTier(e.target.value)}>
                <option value="development">Development</option>
                <option value="testing">Testing</option>
                <option value="staging">Staging</option>
                <option value="production">Production</option>
                <option value="sandbox">Sandbox</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div className="nx-field">
              <label className="nx-label" htmlFor="env-desc">Description</label>
              <input id="env-desc" className="nx-input" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            {formError ? <div className="nx-field-error">{formError}</div> : null}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="nx-btn" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" className="nx-btn nx-btn-primary" disabled={busy}>
                {busy ? 'Creating…' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Environment"
        description={`Delete environment "${pendingDelete?.name}"? Environments with assigned devices cannot be deleted.`}
        confirmLabel="Delete Environment"
        danger
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
