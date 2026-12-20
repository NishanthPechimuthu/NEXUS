import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { Device } from '../models/Device.js';
import { Environment } from '../models/Environment.js';
import { PairingToken } from '../models/PairingToken.js';
import { MonitoringConfiguration } from '../models/MonitoringConfiguration.js';
import { MetricSample } from '../models/MetricSample.js';
import { ServiceState } from '../models/ServiceState.js';
import { Command } from '../models/Command.js';
import { Incident } from '../models/Incident.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { requireAuth, requireRole, requireTotpStepUp } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { generateOpaqueToken, sha256Hex } from '../crypto/secrets.js';
import { computeDeviceConnectivity } from '../services/deviceState.js';
import { disconnectAgentSocket } from '../services/wsHub.js';
import { recordAudit } from '../services/audit.js';
import { isValidServiceName } from '../services/commandService.js';
import { env } from '../config/env.js';

export const devicesRouter = Router();
devicesRouter.use(requireAuth);

const createDeviceSchema = z.object({
  name: z.string().trim().min(2).max(100),
  environmentId: z.string().min(12).max(64),
  tags: z.array(z.string().trim().min(1).max(32)).max(15).optional().default([]),
});

const monitoringConfigSchema = z.object({
  collectionIntervalSeconds: z.number().int().min(10).max(300).optional(),
  collectors: z
    .object({
      cpu: z.boolean().optional(),
      memory: z.boolean().optional(),
      disk: z.boolean().optional(),
      network: z.boolean().optional(),
      uptime: z.boolean().optional(),
      nginx: z.boolean().optional(),
      systemd: z.boolean().optional(),
    })
    .optional(),
  diskMounts: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  networkInterfaces: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
  includeIpAddresses: z.boolean().optional(),
  nginxHealthUrl: z
    .string()
    .trim()
    .max(200)
    .refine(
      (val) =>
        val === '' ||
        /^https?:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?(\/[a-zA-Z0-9._/-]*)?$/.test(val),
      'Nginx health URL must target localhost/127.0.0.1 only so internal status endpoints are not exposed'
    )
    .optional(),
  approvedServices: z
    .array(z.string().trim())
    .max(50)
    .refine((list) => list.every(isValidServiceName), 'One or more service names are invalid')
    .optional(),
  allowServiceControl: z.boolean().optional(),
});

function formatDevice(device, envMap, orgSettings) {
  const health = computeDeviceConnectivity(device, orgSettings);
  const envInfo = envMap.get(String(device.environmentId)) || null;
  return {
    id: String(device._id),
    deviceId: device.deviceId,
    name: device.name,
    hostname: device.hostname || device.name,
    environmentId: String(device.environmentId),
    environment: envInfo ? { id: envInfo.id, name: envInfo.name, tier: envInfo.tier } : null,
    tags: device.tags || [],
    pairingState: device.pairingState,
    credentialVersion: device.credentialVersion || 0,
    osName: device.osName || '',
    osVersion: device.osVersion || '',
    arch: device.arch || '',
    agentVersion: device.agentVersion || '',
    primaryIp: device.primaryIp || '',
    wsConnected: Boolean(device.wsConnected),
    lastHeartbeatAt: device.lastHeartbeatAt,
    lastTelemetryAt: device.lastTelemetryAt,
    dataSource: device.dataSource,
    status: health.status,
    connectivity: health.connectivity,
    heartbeatAgeSeconds: health.ageSeconds,
    statusReason: health.reason || null,
    latestSummary: device.latestSummary || {},
    recentRequests: [...(device.recentRequests || [])].reverse(),
    createdAt: device.createdAt,
  };
}

async function issuePairingTokenForDevice(device, user, req) {
  // Revoke any older pending tokens for this device
  await PairingToken.updateMany(
    { deviceRecordId: device._id, state: 'pending' },
    { $set: { state: 'revoked', revokedAt: new Date() } }
  );

  const rawToken = `nxs_pair_${generateOpaqueToken(32)}`;
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + env.PAIRING_TOKEN_TTL_MINUTES * 60 * 1000);

  await PairingToken.create({
    organizationId: device.organizationId,
    deviceRecordId: device._id,
    deviceId: device.deviceId,
    tokenHash,
    state: 'pending',
    createdBy: user._id,
    expiresAt,
  });

  await recordAudit({
    organizationId: device.organizationId,
    actorId: user._id,
    actorEmail: user.email,
    action: 'device.pairing_token_created',
    targetType: 'device',
    targetId: device.deviceId,
    outcome: 'success',
    severity: 'info',
    req,
    metadata: { expiresAt: expiresAt.toISOString() },
  });

  return { token: rawToken, expiresAt };
}

devicesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '').trim();
    const environmentId = String(req.query.environmentId || '').trim();
    const pairingState = String(req.query.pairingState || '').trim();
    const sortBy = ['name', 'createdAt', 'lastHeartbeatAt'].includes(req.query.sortBy)
      ? req.query.sortBy
      : 'createdAt';
    const sortDir = req.query.sortDir === 'asc' ? 1 : -1;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));

    const filter = { organizationId: req.organizationId };
    if (environmentId) filter.environmentId = environmentId;
    if (pairingState) filter.pairingState = pairingState;
    if (search) {
      const rx = { $regex: escapeRegex(search), $options: 'i' };
      filter.$or = [{ name: rx }, { hostname: rx }, { deviceId: rx }, { tags: rx }];
    }

    const [total, devices, envs] = await Promise.all([
      Device.countDocuments(filter),
      Device.find(filter)
        .sort({ [sortBy]: sortDir })
        .skip((page - 1) * limit)
        .limit(limit),
      Environment.find({ organizationId: req.organizationId }).select('_id name tier'),
    ]);

    const envMap = new Map(
      envs.map((e) => [String(e._id), { id: String(e._id), name: e.name, tier: e.tier }])
    );

    res.json({
      devices: devices.map((d) => formatDevice(d, envMap, req.organization.settings)),
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  })
);

devicesRouter.post(
  '/',
  requireRole('Owner', 'Admin'),
  validate(createDeviceSchema),
  asyncHandler(async (req, res) => {
    const envDoc = await Environment.findOne({
      _id: req.body.environmentId,
      organizationId: req.organizationId,
    });
    if (!envDoc) throw new AppError('Target environment not found', 404, 'ENV_NOT_FOUND');

    const deviceId = `dev_${crypto.randomBytes(8).toString('hex')}`;
    const device = await Device.create({
      deviceId,
      organizationId: req.organizationId,
      environmentId: envDoc._id,
      name: req.body.name,
      tags: req.body.tags,
      pairingState: 'pending',
      dataSource: req.organization.isDemo ? 'SIMULATED' : 'REAL',
      createdBy: req.user._id,
    });

    await MonitoringConfiguration.create({
      organizationId: req.organizationId,
      deviceRecordId: device._id,
      deviceId: device.deviceId,
      updatedBy: req.user._id,
    });

    const pairing = await issuePairingTokenForDevice(device, req.user, req);

    await recordAudit({
      organizationId: req.organizationId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: 'device.created',
      targetType: 'device',
      targetId: device.deviceId,
      outcome: 'success',
      severity: 'info',
      req,
      metadata: { name: device.name, environment: envDoc.name },
    });

    const envMap = new Map([[String(envDoc._id), { id: String(envDoc._id), name: envDoc.name, tier: envDoc.tier }]]);

    res.status(201).json({
      device: formatDevice(device, envMap, req.organization.settings),
      pairing: {
        token: pairing.token,
        expiresAt: pairing.expiresAt,
        ttlMinutes: env.PAIRING_TOKEN_TTL_MINUTES,
        note: 'This one-time pairing token is displayed ONCE and stored only as a SHA-256 hash. It cannot be retrieved again.',
      },
    });
  })
);

devicesRouter.get(
  '/:deviceId',
  asyncHandler(async (req, res) => {
    const device = await Device.findOne({
      deviceId: req.params.deviceId,
      organizationId: req.organizationId,
    });
    if (!device) throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');

    const [envDoc, config, services, recentIncidents, recentCommands, recentAudit, latestPairing] =
      await Promise.all([
        Environment.findById(device.environmentId).select('_id name tier'),
        MonitoringConfiguration.findOne({ deviceRecordId: device._id }),
        ServiceState.find({ deviceId: device.deviceId, organizationId: req.organizationId }).sort({
          serviceName: 1,
        }),
        Incident.find({ deviceId: device.deviceId, organizationId: req.organizationId })
          .sort({ createdAt: -1 })
          .limit(20),
        Command.find({ deviceId: device.deviceId, organizationId: req.organizationId })
          .sort({ createdAt: -1 })
          .limit(25)
          .select('-signature'),
        AuditEvent.find({
          organizationId: req.organizationId,
          targetId: device.deviceId,
        })
          .sort({ occurredAt: -1 })
          .limit(25),
        PairingToken.findOne({ deviceRecordId: device._id }).sort({ createdAt: -1 }).select('state expiresAt consumedAt'),
      ]);

    const envMap = envDoc
      ? new Map([[String(envDoc._id), { id: String(envDoc._id), name: envDoc.name, tier: envDoc.tier }]])
      : new Map();

    res.json({
      device: formatDevice(device, envMap, req.organization.settings),
      pairingMeta: latestPairing
        ? {
            state:
              latestPairing.state === 'pending' && latestPairing.expiresAt < new Date()
                ? 'expired'
                : latestPairing.state,
            expiresAt: latestPairing.expiresAt,
            consumedAt: latestPairing.consumedAt,
          }
        : null,
      configuration: config,
      services,
      incidents: recentIncidents,
      commands: recentCommands,
      audit: recentAudit,
    });
  })
);

devicesRouter.get(
  '/:deviceId/metrics',
  asyncHandler(async (req, res) => {
    const device = await Device.findOne({
      deviceId: req.params.deviceId,
      organizationId: req.organizationId,
    });
    if (!device) throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');

    const rangeMinutes = Math.min(60 * 24 * 7, Math.max(10, Number.parseInt(req.query.rangeMinutes, 10) || 60));
    const since = new Date(Date.now() - rangeMinutes * 60 * 1000);
    const limit = Math.min(360, Math.max(10, Number.parseInt(req.query.limit, 10) || 120));

    const samples = await MetricSample.find({
      deviceId: device.deviceId,
      organizationId: req.organizationId,
      collectedAt: { $gte: since },
    })
      .sort({ collectedAt: 1 })
      .limit(limit);

    res.json({
      deviceId: device.deviceId,
      dataSource: device.dataSource,
      rangeMinutes,
      sampleCount: samples.length,
      samples,
      lastUpdatedAt: samples.length > 0 ? samples[samples.length - 1].collectedAt : null,
    });
  })
);

devicesRouter.put(
  '/:deviceId/configuration',
  requireRole('Owner', 'Admin'),
  validate(monitoringConfigSchema),
  asyncHandler(async (req, res) => {
    const device = await Device.findOne({
      deviceId: req.params.deviceId,
      organizationId: req.organizationId,
    });
    if (!device) throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');

    let config = await MonitoringConfiguration.findOne({ deviceRecordId: device._id });
    if (!config) {
      config = new MonitoringConfiguration({
        organizationId: req.organizationId,
        deviceRecordId: device._id,
        deviceId: device.deviceId,
      });
    }

    if (req.body.collectionIntervalSeconds !== undefined) {
      config.collectionIntervalSeconds = req.body.collectionIntervalSeconds;
    }
    if (req.body.collectors) {
      config.collectors = { ...config.collectors.toObject(), ...req.body.collectors };
    }
    if (req.body.diskMounts !== undefined) config.diskMounts = req.body.diskMounts;
    if (req.body.networkInterfaces !== undefined) config.networkInterfaces = req.body.networkInterfaces;
    if (req.body.includeIpAddresses !== undefined) config.includeIpAddresses = req.body.includeIpAddresses;
    if (req.body.nginxHealthUrl !== undefined) config.nginxHealthUrl = req.body.nginxHealthUrl;
    if (req.body.approvedServices !== undefined) {
      config.approvedServices = [...new Set(req.body.approvedServices)];
    }
    if (req.body.allowServiceControl !== undefined) {
      config.allowServiceControl = req.body.allowServiceControl;
    }
    config.configVersion = (config.configVersion || 1) + 1;
    config.updatedBy = req.user._id;
    await config.save();

    await recordAudit({
      organizationId: req.organizationId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: 'device.monitoring_config_updated',
      targetType: 'device',
      targetId: device.deviceId,
      outcome: 'success',
      severity: req.body.allowServiceControl ? 'warning' : 'info',
      req,
      metadata: {
        configVersion: config.configVersion,
        collectors: config.collectors,
        approvedServices: config.approvedServices,
        allowServiceControl: config.allowServiceControl,
      },
    });

    res.json({ configuration: config });
  })
);

devicesRouter.post(
  '/:deviceId/pairing-token',
  requireRole('Owner', 'Admin'),
  requireTotpStepUp,
  asyncHandler(async (req, res) => {
    const device = await Device.findOne({
      deviceId: req.params.deviceId,
      organizationId: req.organizationId,
    });
    if (!device) throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');

    device.pairingState = 'pending';
    device.credentialHash = null;
    device.hmacSecretEncrypted = null;
    device.wsConnected = false;
    await device.save();

    disconnectAgentSocket(device.deviceId, 'Re-pairing initiated');
    const pairing = await issuePairingTokenForDevice(device, req.user, req);

    res.json({
      message: 'New one-time pairing token generated. Previous credentials have been invalidated.',
      pairing: {
        token: pairing.token,
        expiresAt: pairing.expiresAt,
        ttlMinutes: env.PAIRING_TOKEN_TTL_MINUTES,
      },
    });
  })
);

devicesRouter.post(
  '/:deviceId/rotate-credential',
  requireRole('Owner', 'Admin'),
  requireTotpStepUp,
  asyncHandler(async (req, res) => {
    const device = await Device.findOne({
      deviceId: req.params.deviceId,
      organizationId: req.organizationId,
    });
    if (!device) throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    if (device.pairingState !== 'paired') {
      throw new AppError('Only paired devices can rotate credentials', 409, 'NOT_PAIRED');
    }

    // Rotation issues a fresh re-pairing token so secrets never appear in browser long-term storage
    device.credentialVersion = (device.credentialVersion || 1) + 1;
    device.pairingState = 'pending';
    device.credentialHash = null;
    device.hmacSecretEncrypted = null;
    device.wsConnected = false;
    await device.save();

    disconnectAgentSocket(device.deviceId, 'Credential rotated');
    const pairing = await issuePairingTokenForDevice(device, req.user, req);

    await recordAudit({
      organizationId: req.organizationId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: 'device.credential_rotated',
      targetType: 'device',
      targetId: device.deviceId,
      outcome: 'success',
      severity: 'warning',
      req,
      metadata: { credentialVersion: device.credentialVersion },
    });

    res.json({
      message: 'Device credential invalidated and rotation pairing token created.',
      pairing: {
        token: pairing.token,
        expiresAt: pairing.expiresAt,
        ttlMinutes: env.PAIRING_TOKEN_TTL_MINUTES,
      },
    });
  })
);

devicesRouter.post(
  '/:deviceId/revoke',
  requireRole('Owner', 'Admin'),
  requireTotpStepUp,
  asyncHandler(async (req, res) => {
    const device = await Device.findOne({
      deviceId: req.params.deviceId,
      organizationId: req.organizationId,
    });
    if (!device) throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');

    device.pairingState = 'revoked';
    device.revokedAt = new Date();
    device.revokedReason = String(req.body?.reason || 'Revoked by administrator').slice(0, 200);
    device.credentialHash = null;
    device.hmacSecretEncrypted = null;
    device.wsConnected = false;
    await device.save();

    await PairingToken.updateMany(
      { deviceRecordId: device._id, state: 'pending' },
      { $set: { state: 'revoked', revokedAt: new Date() } }
    );

    disconnectAgentSocket(device.deviceId, 'Device revoked');

    await recordAudit({
      organizationId: req.organizationId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: 'device.revoked',
      targetType: 'device',
      targetId: device.deviceId,
      outcome: 'success',
      severity: 'critical',
      req,
      metadata: { reason: device.revokedReason },
    });

    res.json({ message: 'Device revoked and disconnected immediately.' });
  })
);

devicesRouter.delete(
  '/:deviceId',
  requireRole('Owner', 'Admin'),
  requireTotpStepUp,
  asyncHandler(async (req, res) => {
    const device = await Device.findOne({
      deviceId: req.params.deviceId,
      organizationId: req.organizationId,
    });
    if (!device) throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');

    disconnectAgentSocket(device.deviceId, 'Device deleted');

    await Promise.all([
      PairingToken.deleteMany({ deviceRecordId: device._id }),
      MonitoringConfiguration.deleteMany({ deviceRecordId: device._id }),
      MetricSample.deleteMany({ deviceRecordId: device._id }),
      ServiceState.deleteMany({ deviceRecordId: device._id }),
      Command.deleteMany({ deviceRecordId: device._id }),
      Incident.deleteMany({ deviceRecordId: device._id }),
      Device.deleteOne({ _id: device._id, organizationId: req.organizationId }),
    ]);

    await recordAudit({
      organizationId: req.organizationId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: 'device.deleted',
      targetType: 'device',
      targetId: device.deviceId,
      outcome: 'success',
      severity: 'critical',
      req,
      metadata: { name: device.name, dataSource: device.dataSource },
    });

    res.json({ message: `Device "${device.name}" (${device.deviceId}) deleted.` });
  })
);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
