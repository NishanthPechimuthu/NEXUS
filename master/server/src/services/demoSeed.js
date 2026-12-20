import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Organization } from '../models/Organization.js';
import { Membership } from '../models/Membership.js';
import { Environment } from '../models/Environment.js';
import { Device } from '../models/Device.js';
import { MonitoringConfiguration } from '../models/MonitoringConfiguration.js';
import { MetricSample } from '../models/MetricSample.js';
import { ServiceState } from '../models/ServiceState.js';
import { Incident } from '../models/Incident.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { generateTotpEnrollment } from '../crypto/totp.js';
import { generateRecoveryCodes, normalizeRecoveryCode, sha256Hex } from '../crypto/secrets.js';
import { logger } from './logger.js';

/**
 * Ensures the isolated SIMULATED demo workspace exists.
 * If DEMO_SHOWCASE_EMAIL is configured and that user exists, grants the demo user
 * strictly read-only `Viewer` membership in that organization (never `Owner`/`Admin`
 * and never `canExecuteServiceCommands`).
 */
export async function ensureDemoWorkspace({ forceReseed = false } = {}) {
  const demoPassword = env.DEMO_ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
  let demoUser = await User.findOne({ email: env.DEMO_ADMIN_EMAIL });

  if (!demoUser) {
    const enrollment = generateTotpEnrollment(env.DEMO_ADMIN_EMAIL);
    const plainCodes = generateRecoveryCodes(5);
    demoUser = await User.create({
      email: env.DEMO_ADMIN_EMAIL,
      name: 'Demo Workspace (SIMULATED)',
      passwordHash: await bcrypt.hash(demoPassword, 12),
      status: 'active',
      emailVerifiedAt: new Date(),
      totpEnabled: true,
      totpVerifiedAt: new Date(),
      totpSecretEncrypted: enrollment.encryptedSecret,
      recoveryCodes: plainCodes.map((c) => ({ codeHash: sha256Hex(normalizeRecoveryCode(c)) })),
      isDemoUser: true,
    });
  }

  let demoOrg = await Organization.findOne({ slug: 'nexus-simulated-demo' });
  const orgJustCreated = !demoOrg;
  if (!demoOrg) {
    demoOrg = await Organization.create({
      name: 'NEXUS Demo Workspace (SIMULATED)',
      slug: 'nexus-simulated-demo',
      isDemo: true,
      ownerId: demoUser._id,
    });
  }

  if (!demoUser.defaultOrganizationId) {
    demoUser.defaultOrganizationId = demoOrg._id;
    await demoUser.save();
  }

  await Membership.findOneAndUpdate(
    { userId: demoUser._id, organizationId: demoOrg._id },
    { $set: { role: 'Owner', canExecuteServiceCommands: false } },
    { upsert: true }
  );

  // Link read-only Viewer membership to showcase user's organization if configured
  if (env.DEMO_SHOWCASE_EMAIL) {
    const showcaseUser = await User.findOne({
      email: env.DEMO_SHOWCASE_EMAIL.toLowerCase(),
    }).select('_id defaultOrganizationId');
    if (showcaseUser?.defaultOrganizationId) {
      await Membership.findOneAndUpdate(
        { userId: demoUser._id, organizationId: showcaseUser.defaultOrganizationId },
        { $set: { role: 'Viewer', canExecuteServiceCommands: false } },
        { upsert: true }
      );
    }
  }

  const existingDemoDevices = await Device.countDocuments({
    organizationId: demoOrg._id,
    dataSource: 'SIMULATED',
  });

  if (!forceReseed && !orgJustCreated && existingDemoDevices > 0) {
    return { demoUser, demoOrg, reseeded: false };
  }

  await Promise.all([
    MetricSample.deleteMany({ organizationId: demoOrg._id, dataSource: 'SIMULATED' }),
    ServiceState.deleteMany({ organizationId: demoOrg._id, dataSource: 'SIMULATED' }),
    Incident.deleteMany({ organizationId: demoOrg._id, dataSource: 'SIMULATED' }),
    MonitoringConfiguration.deleteMany({ organizationId: demoOrg._id }),
    Device.deleteMany({ organizationId: demoOrg._id, dataSource: 'SIMULATED' }),
    Environment.deleteMany({ organizationId: demoOrg._id, dataSource: 'SIMULATED' }),
  ]);

  const envDocs = await Environment.insertMany([
    { organizationId: demoOrg._id, name: 'Production', slug: 'production', tier: 'production', dataSource: 'SIMULATED', description: 'Simulated production fleet' },
    { organizationId: demoOrg._id, name: 'Staging', slug: 'staging', tier: 'staging', dataSource: 'SIMULATED', description: 'Simulated staging nodes' },
    { organizationId: demoOrg._id, name: 'Development', slug: 'development', tier: 'development', dataSource: 'SIMULATED', description: 'Simulated dev sandbox' },
  ]);

  const envBySlug = Object.fromEntries(envDocs.map((e) => [e.slug, e]));
  const now = Date.now();

  const fleet = [
    {
      deviceId: 'dev_sim_web01',
      name: 'sim-web-01',
      hostname: 'sim-web-01.nexus.local',
      env: envBySlug.production,
      osName: 'Ubuntu',
      osVersion: '24.04 LTS',
      arch: 'x86_64',
      agentVersion: '1.0.0',
      primaryIp: '10.24.10.11',
      tags: ['simulated', 'nginx', 'frontend'],
      cpuBase: 32,
      memBase: 54,
      diskBase: 41,
      nginxStatus: 'healthy',
      heartbeatAgeSec: 8,
      services: [
        { name: 'nginx', active: 'active', sub: 'running', pid: 1412 },
        { name: 'nexus-agent', active: 'active', sub: 'running', pid: 2291 },
        { name: 'ssh', active: 'active', sub: 'running', pid: 988 },
      ],
    },
    {
      deviceId: 'dev_sim_api01',
      name: 'sim-api-01',
      hostname: 'sim-api-01.nexus.local',
      env: envBySlug.production,
      osName: 'Debian',
      osVersion: '12 (Bookworm)',
      arch: 'x86_64',
      agentVersion: '1.0.0',
      primaryIp: '10.24.10.21',
      tags: ['simulated', 'api', 'node'],
      cpuBase: 79,
      memBase: 71,
      diskBase: 62,
      nginxStatus: 'healthy',
      heartbeatAgeSec: 12,
      services: [
        { name: 'nginx', active: 'active', sub: 'running', pid: 1120 },
        { name: 'nexus-agent', active: 'active', sub: 'running', pid: 1844 },
        { name: 'redis-server', active: 'failed', sub: 'failed', pid: null },
      ],
    },
    {
      deviceId: 'dev_sim_stg01',
      name: 'sim-staging-01',
      hostname: 'sim-staging-01.nexus.local',
      env: envBySlug.staging,
      osName: 'Ubuntu',
      osVersion: '22.04 LTS',
      arch: 'arm64',
      agentVersion: '1.0.0',
      primaryIp: '10.24.20.15',
      tags: ['simulated', 'staging'],
      cpuBase: 19,
      memBase: 42,
      diskBase: 28,
      nginxStatus: 'degraded',
      heartbeatAgeSec: 18,
      services: [
        { name: 'nginx', active: 'active', sub: 'running', pid: 891 },
        { name: 'nexus-agent', active: 'active', sub: 'running', pid: 1204 },
      ],
    },
    {
      deviceId: 'dev_sim_dev01',
      name: 'sim-dev-01',
      hostname: 'sim-dev-01.nexus.local',
      env: envBySlug.development,
      osName: 'Debian',
      osVersion: '12 (Bookworm)',
      arch: 'x86_64',
      agentVersion: '1.0.0',
      primaryIp: '10.24.30.7',
      tags: ['simulated', 'offline-example'],
      cpuBase: 12,
      memBase: 31,
      diskBase: 18,
      nginxStatus: 'unknown',
      heartbeatAgeSec: 420,
      services: [{ name: 'nexus-agent', active: 'unknown', sub: 'unknown', pid: null }],
    },
  ];

  for (const node of fleet) {
    const lastHeartbeatAt = new Date(now - node.heartbeatAgeSec * 1000);
    const device = await Device.create({
      deviceId: node.deviceId,
      organizationId: demoOrg._id,
      environmentId: node.env._id,
      name: node.name,
      hostname: node.hostname,
      tags: node.tags,
      pairingState: 'paired',
      credentialVersion: 1,
      pairedAt: new Date(now - 7 * 24 * 3600 * 1000),
      osName: node.osName,
      osVersion: node.osVersion,
      arch: node.arch,
      agentVersion: node.agentVersion,
      primaryIp: node.primaryIp,
      lastHeartbeatAt,
      lastTelemetryAt: lastHeartbeatAt,
      wsConnected: node.heartbeatAgeSec < 45,
      dataSource: 'SIMULATED',
      createdBy: demoUser._id,
      latestSummary: {
        cpuPercent: node.cpuBase,
        memoryPercent: node.memBase,
        memoryUsedBytes: Math.round((node.memBase / 100) * 8 * 1024 ** 3),
        memoryTotalBytes: 8 * 1024 ** 3,
        diskPercent: node.diskBase,
        loadAvg1m: Number((node.cpuBase / 35).toFixed(2)),
        uptimeSeconds: 14 * 86400 + 3820,
        nginxStatus: node.nginxStatus,
      },
    });

    await MonitoringConfiguration.create({
      organizationId: demoOrg._id,
      deviceRecordId: device._id,
      deviceId: device.deviceId,
      collectionIntervalSeconds: 30,
      collectors: { cpu: true, memory: true, disk: true, network: true, uptime: true, nginx: true, systemd: true },
      diskMounts: ['/'],
      networkInterfaces: ['eth0'],
      approvedServices: node.services.map((s) => s.name),
      allowServiceControl: false,
      updatedBy: demoUser._id,
    });

    const samples = [];
    for (let i = 29; i >= 0; i -= 1) {
      const collectedAt = new Date(now - i * 2 * 60 * 1000 - node.heartbeatAgeSec * 1000);
      const jitter = Math.sin(i * 0.7) * 5;
      const cpu = Math.min(99, Math.max(2, Number((node.cpuBase + jitter).toFixed(1))));
      const mem = Math.min(98, Math.max(10, Number((node.memBase + jitter * 0.4).toFixed(1))));
      samples.push({
        sampleId: `sim_${node.deviceId}_${i}`,
        organizationId: demoOrg._id,
        deviceRecordId: device._id,
        deviceId: device.deviceId,
        collectedAt,
        receivedAt: collectedAt,
        dataSource: 'SIMULATED',
        agentVersion: node.agentVersion,
        cpu: { usagePercent: cpu, cores: 4 },
        memory: {
          usedBytes: Math.round((mem / 100) * 8 * 1024 ** 3),
          totalBytes: 8 * 1024 ** 3,
          usagePercent: mem,
        },
        disk: {
          filesystems: [
            {
              mount: '/',
              usedBytes: Math.round((node.diskBase / 100) * 80 * 1024 ** 3),
              totalBytes: 80 * 1024 ** 3,
              usagePercent: node.diskBase,
            },
          ],
        },
        network: {
          interfaces: [
            {
              name: 'eth0',
              rxBytes: 120_000_000 + (30 - i) * 450_000,
              txBytes: 84_000_000 + (30 - i) * 320_000,
              ipv4: node.primaryIp,
            },
          ],
        },
        uptime: {
          seconds: 14 * 86400 + (30 - i) * 120,
          loadAvg1m: Number((cpu / 35).toFixed(2)),
          loadAvg5m: Number((cpu / 38).toFixed(2)),
          loadAvg15m: Number((cpu / 40).toFixed(2)),
        },
        nginx: {
          status: node.nginxStatus,
          httpStatus: node.nginxStatus === 'healthy' ? 200 : node.nginxStatus === 'degraded' ? 502 : 0,
          responseMs: node.nginxStatus === 'healthy' ? 14 : 420,
        },
        collectorHealth: { cpu: 'ok', memory: 'ok', disk: 'ok', network: 'ok', uptime: 'ok', nginx: 'ok', systemd: 'ok' },
      });
    }
    await MetricSample.insertMany(samples);

    await ServiceState.insertMany(
      node.services.map((s) => ({
        organizationId: demoOrg._id,
        deviceRecordId: device._id,
        deviceId: device.deviceId,
        serviceName: s.name,
        activeState: s.active,
        subState: s.sub,
        enabledState: 'enabled',
        pid: s.pid,
        dataSource: 'SIMULATED',
        observedAt: lastHeartbeatAt,
      }))
    );

    if (node.deviceId === 'dev_sim_api01') {
      await Incident.create({
        organizationId: demoOrg._id,
        deviceRecordId: device._id,
        deviceId: device.deviceId,
        type: 'cpu_high',
        severity: 'warning',
        title: '[SIMULATED] Elevated CPU utilization on sim-api-01 (79.0%)',
        details: 'Seeded example warning for UI preview only.',
        dataSource: 'SIMULATED',
      });
      await Incident.create({
        organizationId: demoOrg._id,
        deviceRecordId: device._id,
        deviceId: device.deviceId,
        type: 'service_failed',
        severity: 'critical',
        title: '[SIMULATED] Service redis-server is failed on sim-api-01',
        details: 'Seeded example critical alert for UI preview only.',
        dataSource: 'SIMULATED',
      });
    }

    if (node.deviceId === 'dev_sim_dev01') {
      await Incident.create({
        organizationId: demoOrg._id,
        deviceRecordId: device._id,
        deviceId: device.deviceId,
        type: 'heartbeat_offline',
        severity: 'warning',
        title: '[SIMULATED] Heartbeat overdue on sim-dev-01',
        details: 'No heartbeat received for 420s. Network or agent failure is possible; VM power state is unknown.',
        dataSource: 'SIMULATED',
      });
    }
  }

  await AuditEvent.create({
    organizationId: demoOrg._id,
    actorId: demoUser._id,
    actorEmail: demoUser.email,
    actorType: 'system',
    action: 'demo.workspace_seeded',
    targetType: 'organization',
    targetId: String(demoOrg._id),
    outcome: 'success',
    severity: 'info',
    metadata: { dataSource: 'SIMULATED', deviceCount: fleet.length },
  });

  logger.info('Demo workspace seeded successfully (all records tagged SIMULATED)', {
    organizationId: String(demoOrg._id),
    devices: fleet.length,
  });

  return { demoUser, demoOrg, reseeded: true };
}
