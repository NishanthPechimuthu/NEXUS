import { StatusBadge } from './StatusBadge.jsx';

export function DeviceHealthIndicator({ status, connectivity, reason }) {
  const label = connectivity === 'Stale' ? 'Warning (Stale)' : status || 'Unknown';
  return (
    <span title={reason || label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <StatusBadge status={status} label={label} />
    </span>
  );
}

export function LastSeen({ timestamp, ageSeconds }) {
  if (!timestamp) {
    return <span className="mono" style={{ color: 'var(--nx-text-secondary)', fontSize: 12.5 }}>Never</span>;
  }
  const date = new Date(timestamp);
  const diffSec =
    typeof ageSeconds === 'number'
      ? ageSeconds
      : Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));

  let relative = `${diffSec}s ago`;
  if (diffSec >= 86400) relative = `${Math.floor(diffSec / 86400)}d ago`;
  else if (diffSec >= 3600) relative = `${Math.floor(diffSec / 3600)}h ago`;
  else if (diffSec >= 60) relative = `${Math.floor(diffSec / 60)}m ago`;

  return (
    <span className="mono" title={date.toISOString()} style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>
      {relative}
    </span>
  );
}

export function CommandStatus({ status }) {
  const map = {
    queued: 'Queued',
    delivered: 'Delivered',
    executing: 'Executing',
    succeeded: 'Succeeded',
    failed: 'Failed',
    expired: 'Expired',
    rejected: 'Rejected',
  };
  return <StatusBadge status={status} label={map[status] || status} />;
}

export function AuditEventRow({ event }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '150px 1fr auto',
        gap: 10,
        alignItems: 'center',
        padding: '8px 0',
        borderBottom: '1px solid var(--nx-border)',
        fontSize: 13,
      }}
    >
      <span className="mono" style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
        {new Date(event.occurredAt).toLocaleString()}
      </span>
      <div style={{ minWidth: 0 }}>
        <span className="mono" style={{ color: 'var(--nx-text-primary)', fontWeight: 500 }}>
          {event.action}
        </span>
        {event.targetId ? (
          <span className="mono" style={{ color: 'var(--nx-text-secondary)', marginLeft: 8, fontSize: 12 }}>
            → {event.targetId}
          </span>
        ) : null}
        {event.actorEmail ? (
          <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>by {event.actorEmail}</div>
        ) : null}
      </div>
      <StatusBadge status={event.outcome === 'success' ? 'succeeded' : 'failed'} label={event.outcome} />
    </div>
  );
}
