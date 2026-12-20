/**
 * Accessible SVG time-series chart with explicit units, time range,
 * last-updated label, and gap preservation (never connects across missing intervals).
 */
export function SparkChart({
  title,
  unit = '%',
  data = [],
  valueKey,
  color = 'var(--nx-accent)',
  maxValue = 100,
  rangeLabel = 'Last 60m',
  lastUpdatedAt,
  gapThresholdMs = 5 * 60 * 1000,
}) {
  const width = 560;
  const height = 150;
  const padLeft = 38;
  const padRight = 12;
  const padTop = 12;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const points = data
    .map((sample) => {
      const value = valueKey(sample);
      const ts = new Date(sample.collectedAt).getTime();
      return typeof value === 'number' && Number.isFinite(ts) ? { ts, value } : null;
    })
    .filter(Boolean);

  if (points.length === 0) {
    return (
      <div className="nx-subpanel">
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
          <strong>{title}</strong>
          <span style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>{rangeLabel}</span>
        </div>
        <div style={{ color: 'var(--nx-text-secondary)', fontSize: 13, padding: '20px 0' }}>
          No data recorded in selected range.
        </div>
      </div>
    );
  }

  const minTs = points[0].ts;
  const maxTs = Math.max(minTs + 1, points[points.length - 1].ts);
  const effectiveMax = maxValue ?? Math.max(10, ...points.map((p) => p.value));

  const toX = (ts) => padLeft + ((ts - minTs) / (maxTs - minTs)) * plotW;
  const toY = (val) => padTop + plotH - (Math.min(effectiveMax, Math.max(0, val)) / effectiveMax) * plotH;

  // Split path segments on missing data gaps so missing points are never falsely interpolated
  const segments = [];
  let currentSeg = [];
  for (let i = 0; i < points.length; i += 1) {
    if (i > 0 && points[i].ts - points[i - 1].ts > gapThresholdMs) {
      if (currentSeg.length > 0) segments.push(currentSeg);
      currentSeg = [];
    }
    currentSeg.push(points[i]);
  }
  if (currentSeg.length > 0) segments.push(currentSeg);

  const latest = points[points.length - 1].value;
  const avg = points.reduce((s, p) => s + p.value, 0) / points.length;
  const maxObserved = Math.max(...points.map((p) => p.value));

  return (
    <div className="nx-subpanel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <div>
          <strong>{title}</strong>
          <span className="mono" style={{ marginLeft: 10, color, fontSize: 14 }}>
            {latest.toFixed(1)} {unit}
          </span>
        </div>
        <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
          {rangeLabel}
          {lastUpdatedAt ? ` · Updated ${new Date(lastUpdatedAt).toLocaleTimeString()}` : ''}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label={`${title}: latest ${latest.toFixed(1)}${unit}, average ${avg.toFixed(1)}${unit}, peak ${maxObserved.toFixed(1)}${unit} over ${rangeLabel}.`}
      >
        {[0, 0.5, 1].map((frac) => {
          const y = padTop + plotH * (1 - frac);
          const label = Math.round(effectiveMax * frac);
          return (
            <g key={frac}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#46505C" strokeDasharray="3 3" strokeWidth="1" />
              <text x={padLeft - 6} y={y + 4} textAnchor="end" fill="#AAB4C0" fontSize="10" fontFamily="JetBrains Mono, monospace">
                {label}
              </text>
            </g>
          );
        })}

        {segments.map((seg, segIdx) => {
          const d = seg
            .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.ts).toFixed(1)} ${toY(p.value).toFixed(1)}`)
            .join(' ');
          return <path key={segIdx} d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />;
        })}

        {points.length <= 40
          ? points.map((p, idx) => (
              <circle key={idx} cx={toX(p.ts)} cy={toY(p.value)} r="2.2" fill={color} />
            ))
          : null}

        <text x={padLeft} y={height - 6} fill="#AAB4C0" fontSize="10" fontFamily="JetBrains Mono, monospace">
          {new Date(minTs).toLocaleTimeString()}
        </text>
        <text x={width - padRight} y={height - 6} textAnchor="end" fill="#AAB4C0" fontSize="10" fontFamily="JetBrains Mono, monospace">
          {new Date(maxTs).toLocaleTimeString()}
        </text>
      </svg>

      <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)', marginTop: 6 }}>
        Avg: <span className="mono">{avg.toFixed(1)} {unit}</span> · Peak:{' '}
        <span className="mono">{maxObserved.toFixed(1)} {unit}</span> · Samples:{' '}
        <span className="mono">{points.length}</span>
      </div>
    </div>
  );
}
