import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  XCircle,
} from 'lucide-react';

const ICON_MAP = {
  online: CheckCircle2,
  active: CheckCircle2,
  healthy: CheckCircle2,
  paired: CheckCircle2,
  succeeded: CheckCircle2,
  success: CheckCircle2,
  warning: AlertTriangle,
  stale: AlertTriangle,
  degraded: AlertTriangle,
  simulated: AlertTriangle,
  pending: Clock,
  queued: Clock,
  critical: XCircle,
  offline: XCircle,
  failed: XCircle,
  rejected: XCircle,
  revoked: XCircle,
  unreachable: XCircle,
  expired: XCircle,
  executing: Loader2,
  delivered: Clock,
  unknown: HelpCircle,
  inactive: HelpCircle,
};

export function StatusBadge({ status = 'Unknown', label }) {
  const key = String(status || 'unknown').toLowerCase();
  const Icon = ICON_MAP[key] || HelpCircle;
  const text = label || String(status || 'Unknown');
  return (
    <span className={`nx-badge nx-badge-${key}`} role="status" aria-label={`Status: ${text}`}>
      <Icon size={13} aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}
