import { env } from '../config/env.js';

/**
 * Computes consistent status labels per STYLE_GUIDE.md:
 * Online | Offline | Warning | Critical | Unknown | Pending
 *
 * Note: Never infers VM power-off solely from missed heartbeats.
 */
export function computeDeviceConnectivity(device, orgSettings = {}) {
  if (!device) return { connectivity: 'Unknown', status: 'Unknown', ageSeconds: null };
  if (device.pairingState === 'pending') {
    return { connectivity: 'Pending', status: 'Pending', ageSeconds: null };
  }
  if (device.pairingState === 'revoked') {
    return { connectivity: 'Offline', status: 'Offline', ageSeconds: null, reason: 'Device revoked' };
  }
  if (!device.lastHeartbeatAt) {
    return { connectivity: 'Unknown', status: 'Unknown', ageSeconds: null, reason: 'No heartbeat received' };
  }

  const staleThreshold = orgSettings.heartbeatStaleSeconds || env.HEARTBEAT_STALE_THRESHOLD_SECONDS;
  const offlineThreshold = orgSettings.heartbeatOfflineSeconds || env.HEARTBEAT_OFFLINE_THRESHOLD_SECONDS;
  const ageSeconds = Math.max(0, Math.round((Date.now() - new Date(device.lastHeartbeatAt).getTime()) / 1000));

  if (ageSeconds > offlineThreshold) {
    return {
      connectivity: 'Offline',
      status: 'Offline',
      ageSeconds,
      reason: `Heartbeat overdue (${ageSeconds}s > ${offlineThreshold}s threshold; network or agent failure possible)`,
    };
  }

  if (ageSeconds > staleThreshold) {
    return {
      connectivity: 'Stale',
      status: 'Warning',
      ageSeconds,
      reason: `Heartbeat delayed (${ageSeconds}s > ${staleThreshold}s stale threshold)`,
    };
  }

  const summary = device.latestSummary || {};
  const cpuWarn = orgSettings.cpuWarningThreshold ?? 75;
  const cpuCrit = orgSettings.cpuCriticalThreshold ?? 90;
  const memWarn = orgSettings.memoryWarningThreshold ?? 80;
  const memCrit = orgSettings.memoryCriticalThreshold ?? 92;
  const diskWarn = orgSettings.diskWarningThreshold ?? 80;
  const diskCrit = orgSettings.diskCriticalThreshold ?? 92;

  if (
    (summary.cpuPercent !== null && summary.cpuPercent !== undefined && summary.cpuPercent >= cpuCrit) ||
    (summary.memoryPercent !== null && summary.memoryPercent !== undefined && summary.memoryPercent >= memCrit) ||
    (summary.diskPercent !== null && summary.diskPercent !== undefined && summary.diskPercent >= diskCrit) ||
    summary.nginxStatus === 'unreachable'
  ) {
    return { connectivity: 'Online', status: 'Critical', ageSeconds };
  }

  if (
    (summary.cpuPercent !== null && summary.cpuPercent !== undefined && summary.cpuPercent >= cpuWarn) ||
    (summary.memoryPercent !== null && summary.memoryPercent !== undefined && summary.memoryPercent >= memWarn) ||
    (summary.diskPercent !== null && summary.diskPercent !== undefined && summary.diskPercent >= diskWarn) ||
    summary.nginxStatus === 'degraded'
  ) {
    return { connectivity: 'Online', status: 'Warning', ageSeconds };
  }

  return { connectivity: 'Online', status: 'Online', ageSeconds };
}
