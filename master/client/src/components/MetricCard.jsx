export function MetricCard({ label, value, unit = '', meta = '', tone = 'default', icon: Icon }) {
  const valueColor =
    tone === 'critical'
      ? 'var(--nx-critical)'
      : tone === 'warning'
        ? 'var(--nx-warning)'
        : tone === 'success'
          ? 'var(--nx-success)'
          : tone === 'accent'
            ? 'var(--nx-accent)'
            : 'var(--nx-text-primary)';

  const display = value === null || value === undefined || value === '' ? '—' : value;

  return (
    <div className="nx-metric-card">
      <div className="nx-metric-label">
        <span>{label}</span>
        {Icon ? <Icon size={15} aria-hidden="true" /> : null}
      </div>
      <div className="nx-metric-value" style={{ color: valueColor }}>
        {display}
        {display !== '—' && unit ? (
          <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--nx-text-secondary)', marginLeft: 4 }}>
            {unit}
          </span>
        ) : null}
      </div>
      {meta ? <div className="nx-metric-meta">{meta}</div> : null}
    </div>
  );
}
