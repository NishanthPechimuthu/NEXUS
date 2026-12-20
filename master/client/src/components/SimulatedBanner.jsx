import { AlertTriangle } from 'lucide-react';

export function SimulatedBanner({ compact = false }) {
  return (
    <div
      className="nx-banner"
      role="note"
      style={compact ? { padding: '6px 10px', fontSize: 12 } : undefined}
    >
      <AlertTriangle size={16} style={{ color: 'var(--nx-warning)', flexShrink: 0 }} aria-hidden="true" />
      <span>
        <strong>SIMULATED</strong> — Demo workspace data is synthetic for interface preview only. Real
        administrative commands are disabled on simulated devices.
      </span>
    </div>
  );
}
