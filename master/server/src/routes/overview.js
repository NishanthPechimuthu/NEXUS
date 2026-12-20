import { Router } from 'express';
import { Device } from '../models/Device.js';
import { Environment } from '../models/Environment.js';
import { Incident } from '../models/Incident.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { ServiceState } from '../models/ServiceState.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { computeDeviceConnectivity } from '../services/deviceState.js';
import { getCryptoStatusForApi } from '../crypto/pqProvider.js';

export const overviewRouter = Router();
overviewRouter.use(requireAuth);

overviewRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const [devices, envs, incidents, auditEvents, services] = await Promise.all([
      Device.find({ organizationId: req.organizationId }),
      Environment.find({ organizationId: req.organizationId }).sort({ name: 1 }),
      Incident.find({ organizationId: req.organizationId, status: { $in: ['open', 'acknowledged'] } })
        .sort({ createdAt: -1 })
        .limit(8),
      AuditEvent.find({ organizationId: req.organizationId })
        .sort({ occurredAt: -1 })
        .limit(10),
      ServiceState.find({ organizationId: req.organizationId }),
    ]);

    let online = 0;
    let offline = 0;
    let warning = 0;
    let critical = 0;
    let pending = 0;
    let unknown = 0;

    let cpuSum = 0;
    let cpuCount = 0;
    let memSum = 0;
    let memCount = 0;
    let diskSum = 0;
    let diskCount = 0;

    const envBreakdownMap = new Map(
      envs.map((e) => [
        String(e._id),
        { id: String(e._id), name: e.name, tier: e.tier, total: 0, online: 0, alerts: 0 },
      ])
    );

    const deviceSummaries = devices.map((d) => {
      const health = computeDeviceConnectivity(d, req.organization.settings);
      if (health.connectivity === 'Online') online += 1;
      else if (health.connectivity === 'Offline') offline += 1;
      else if (health.connectivity === 'Pending') pending += 1;
      else if (health.connectivity === 'Unknown') unknown += 1;

      if (health.status === 'Warning') warning += 1;
      if (health.status === 'Critical') critical += 1;

      const s = d.latestSummary || {};
      if (typeof s.cpuPercent === 'number') {
        cpuSum += s.cpuPercent;
        cpuCount += 1;
      }
      if (typeof s.memoryPercent === 'number') {
        memSum += s.memoryPercent;
        memCount += 1;
      }
      if (typeof s.diskPercent === 'number') {
        diskSum += s.diskPercent;
        diskCount += 1;
      }

      const bucket = envBreakdownMap.get(String(d.environmentId));
      if (bucket) {
        bucket.total += 1;
        if (health.connectivity === 'Online') bucket.online += 1;
        if (health.status === 'Warning' || health.status === 'Critical') bucket.alerts += 1;
      }

      return {
        deviceId: d.deviceId,
        name: d.name,
        hostname: d.hostname || d.name,
        status: health.status,
        connectivity: health.connectivity,
        lastHeartbeatAt: d.lastHeartbeatAt,
        heartbeatAgeSeconds: health.ageSeconds,
        dataSource: d.dataSource,
        cpuPercent: s.cpuPercent ?? null,
        memoryPercent: s.memoryPercent ?? null,
        diskPercent: s.diskPercent ?? null,
      };
    });

    res.json({
      isDemo: Boolean(req.organization.isDemo),
      dataSource: req.organization.isDemo ? 'SIMULATED' : 'REAL',
      counts: {
        totalDevices: devices.length,
        online,
        offline,
        warning,
        critical,
        pending,
        unknown,
        openIncidents: incidents.length,
        monitoredServices: services.length,
        degradedServices: services.filter((sv) => sv.activeState === 'failed').length,
      },
      utilization: {
        avgCpuPercent: cpuCount > 0 ? Number((cpuSum / cpuCount).toFixed(1)) : null,
        avgMemoryPercent: memCount > 0 ? Number((memSum / memCount).toFixed(1)) : null,
        avgDiskPercent: diskCount > 0 ? Number((diskSum / diskCount).toFixed(1)) : null,
        reportingDevices: Math.max(cpuCount, memCount, diskCount),
      },
      environmentBreakdown: [...envBreakdownMap.values()],
      devices: deviceSummaries,
      recentIncidents: incidents,
      recentAudit: auditEvents,
      cryptography: getCryptoStatusForApi(),
      generatedAt: new Date().toISOString(),
    });
  })
);
