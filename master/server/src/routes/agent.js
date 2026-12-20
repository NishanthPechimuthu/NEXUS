import { Router } from 'express';
import { z } from 'zod';
import { Device } from '../models/Device.js';
import { PairingToken } from '../models/PairingToken.js';
import { MonitoringConfiguration } from '../models/MonitoringConfiguration.js';
import { MetricSample } from '../models/MetricSample.js';
import { ServiceState } from '../models/ServiceState.js';
import { Command } from '../models/Command.js';
import { Incident } from '../models/Incident.js';
import { Organization } from '../models/Organization.js';
import { requireAgentAuth } from '../middleware/agentAuth.js';
import { pairingRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { encryptSecret, generateOpaqueToken, sha256Hex } from '../crypto/secrets.js';
import { expireStaleCommands } from '../services/commandService.js';
import { recordAudit } from '../services/audit.js';
import { env } from '../config/env.js';

export const agentRouter = Router();

const pairSchema = z.object({
  pairingToken: z.string().min(20).max(200),
  hostname: z.string().trim().max(253).optional().default(''),
  osName: z.string().trim().max(80).optional().default(''),
  osVersion: z.string().trim().max(80).optional().default(''),
  arch: z.string().trim().max(40).optional().default(''),
  agentVersion: z.string().trim().max(40).optional().default('1.0.0'),
  primaryIp: z.string().trim().max(64).optional().default(''),
});

const heartbeatSchema = z.object({
  agentVersion: z.string().trim().max(40).optional(),
  hostname: z.string().trim().max(253).optional(),
  primaryIp: z.string().trim().max(64).optional(),
});

const telemetrySchema = z.object({
  sampleId: z.string().min(8).max(120),
  collectedAt: z.string().datetime(),
  agentVersion: z.string().trim().max(40).optional().default(''),
  cpu: z
    .object({
      usagePercent: z.number().min(0).max(100),
      cores: z.number().int().min(1).max(1024),
    })
    .optional(),
  memory: z
    .object({
      usedBytes: z.number().min(0),
      totalBytes: z.number().min(0),
      usagePercent: z.number().min(0).max(100),
    })
    .optional(),
  disk: z
    .object({
      filesystems: z
        .array(
          z.object({
            mount: z.string().max(120),
            usedBytes: z.number().min(0),
            totalBytes: z.number().min(0),
            usagePercent: z.number().min(0).max(100),
          })
        )
        .max(32),
    })
    .optional(),
  network: z
    .object({
      interfaces: z
        .array(
          z.object({
            name: z.string().max(64),
            rxBytes: z.number().min(0),
            txBytes: z.number().min(0),
            ipv4: z.string().max(64).optional().default(''),
          })
        )
        .max(32),
    })
    .optional(),
  uptime: z
    .object({
      seconds: z.number().min(0),
      loadAvg1m: z.number().min(0),
      loadAvg5m: z.number().min(0),
      loadAvg15m: z.number().min(0),
    })
    .optional(),
  nginx: z
    .object({
      status: z.enum(['healthy', 'degraded', 'unreachable', 'unknown']),
      httpStatus: z.number().int().min(0).max(599).optional(),
      responseMs: z.number().min(0).max(60000).optional(),
      activeConnections: z.number().int().min(0).optional(),
    })
    .optional(),
  services: z
    .array(
      z.object({
        serviceName: z.string().min(1).max(128),
        activeState: z.enum([
          'active',
          'inactive',
          'failed',
          'activating',
          'deactivating',
          'reloading',
          'unknown',
        ]),
        subState: z.string().max(64).optional().default('unknown'),
        enabledState: z.string().max(64).optional().default('unknown'),
        pid: z.number().int().min(0).nullable().optional().default(null),
      })
    )
    .max(64)
    .optional(),
  collectorHealth: z.record(z.string().max(32), z.string().max(64)).optional().default({}),
});

const commandResultSchema = z.object({
  status: z.enum(['executing', 'succeeded', 'failed', 'rejected']),
  exitCode: z.number().int().min(-255).max(255).nullable().optional(),
  output: z.string().max(4096).optional().default(''),
  errorReason: z.string().max(512).optional().default(''),
});

// Public pairing endpoint (strictly rate-limited, single-use hashed token)
agentRouter.post(
  '/pair',
  pairingRateLimiter,
  validate(pairSchema),
  asyncHandler(async (req, res) => {
    const tokenHash = sha256Hex(req.body.pairingToken);
    const now = new Date();

    // Atomic single-use consumption
    const tokenDoc = await PairingToken.findOneAndUpdate(
      { tokenHash, state: 'pending', expiresAt: { $gt: now } },
      {
        $set: {
          state: 'consumed',
          consumedAt: now,
          consumedFromIp: String(req.ip || '').slice(0, 100),
        },
        $inc: { attemptCount: 1 },
      },
      { new: false }
    );

    if (!tokenDoc) {
      const existing = await PairingToken.findOne({ tokenHash });
      if (existing && existing.state === 'consumed') {
        throw new AppError('Pairing token has already been used', 409, 'PAIRING_TOKEN_REUSED');
      }
      if (existing && existing.state === 'revoked') {
        throw new AppError('Pairing token has been revoked', 403, 'PAIRING_TOKEN_REVOKED');
      }
      if (existing && existing.expiresAt <= now) {
        await PairingToken.updateOne({ _id: existing._id }, { $set: { state: 'expired' } });
        throw new AppError('Pairing token has expired', 410, 'PAIRING_TOKEN_EXPIRED');
      }
      throw new AppError('Invalid pairing token', 401, 'PAIRING_TOKEN_INVALID');
    }

    const device = await Device.findById(tokenDoc.deviceRecordId);
    if (!device || device.pairingState === 'revoked') {
      throw new AppError('Target device is unavailable or revoked', 403, 'DEVICE_UNAVAILABLE');
    }

    // Generate separate long-term device credential and HMAC signing secret
    const deviceCredential = `nxs_dev_${generateOpaqueToken(32)}`;
    const hmacSecret = generateOpaqueToken(32);

    device.pairingState = 'paired';
    device.credentialHash = sha256Hex(deviceCredential);
    device.credentialVersion = (device.credentialVersion || 0) + 1;
    device.hmacSecretEncrypted = encryptSecret(
      hmacSecret,
      env.deviceSecretEncryptionKeyHex,
      'DEVICE_SECRET_ENCRYPTION_KEY'
    );
    device.pairedAt = now;
    device.lastHeartbeatAt = now;
    device.hostname = req.body.hostname || device.hostname || device.name;
    device.osName = req.body.osName;
    device.osVersion = req.body.osVersion;
    device.arch = req.body.arch;
    device.agentVersion = req.body.agentVersion;
    device.primaryIp = req.body.primaryIp;
    await device.save();

    const config = await MonitoringConfiguration.findOne({ deviceRecordId: device._id });

    await recordAudit({
      organizationId: device.organizationId,
      actorType: 'agent',
      action: 'device.paired',
      targetType: 'device',
      targetId: device.deviceId,
      outcome: 'success',
      severity: 'info',
      req,
      metadata: {
        hostname: device.hostname,
        osName: device.osName,
        agentVersion: device.agentVersion,
        credentialVersion: device.credentialVersion,
      },
    });

    res.status(200).json({
      deviceId: device.deviceId,
      organizationId: String(device.organizationId),
      deviceCredential,
      hmacSecret,
      credentialVersion: device.credentialVersion,
      monitoringConfiguration: config,
    });
  })
);

// Authenticated Agent routes below
agentRouter.use(requireAgentAuth);

agentRouter.get(
  '/config',
  asyncHandler(async (req, res) => {
    const config = await MonitoringConfiguration.findOne({ deviceRecordId: req.device._id });
    res.json({
      deviceId: req.device.deviceId,
      configuration: config,
    });
  })
);

agentRouter.post(
  '/heartbeat',
  validate(heartbeatSchema),
  asyncHandler(async (req, res) => {
    const updates = { lastHeartbeatAt: new Date() };
    if (req.body.agentVersion) updates.agentVersion = req.body.agentVersion;
    if (req.body.hostname) updates.hostname = req.body.hostname;
    if (req.body.primaryIp) updates.primaryIp = req.body.primaryIp;

    await Device.updateOne({ _id: req.device._id }, { $set: updates });

    // Deliver any pending unexpired commands for HTTPS poll fallback
    await expireStaleCommands(req.device.deviceId);
    const pendingCommands = await Command.find({
      deviceId: req.device.deviceId,
      status: 'queued',
      expiresAt: { $gt: new Date() },
    })
      .sort({ issuedAt: 1 })
      .limit(5);

    const commands = [];
    for (const cmd of pendingCommands) {
      cmd.status = 'delivered';
      cmd.deliveredAt = new Date();
      cmd.deliveryChannel = 'poll';
      await cmd.save();
      commands.push({
        commandId: cmd.commandId,
        deviceId: cmd.deviceId,
        organizationId: String(cmd.organizationId),
        serviceName: cmd.serviceName,
        operation: cmd.operation,
        issuedAt: cmd.issuedAt.toISOString(),
        expiresAt: cmd.expiresAt.toISOString(),
        signature: cmd.signature,
      });
    }

    res.json({
      ok: true,
      serverTime: new Date().toISOString(),
      commands,
    });
  })
);

agentRouter.post(
  '/telemetry',
  validate(telemetrySchema),
  asyncHandler(async (req, res) => {
    const config = await MonitoringConfiguration.findOne({ deviceRecordId: req.device._id });
    const collectors = config?.collectors || {};

    // Filter out any collector payloads that are disabled by policy
    const filtered = {
      sampleId: req.body.sampleId,
      organizationId: req.device.organizationId,
      deviceRecordId: req.device._id,
      deviceId: req.device.deviceId,
      collectedAt: new Date(req.body.collectedAt),
      receivedAt: new Date(),
      dataSource: 'REAL',
      agentVersion: req.body.agentVersion || req.device.agentVersion || '',
      collectorHealth: req.body.collectorHealth || {},
    };

    if (collectors.cpu && req.body.cpu) filtered.cpu = req.body.cpu;
    if (collectors.memory && req.body.memory) filtered.memory = req.body.memory;
    if (collectors.disk && req.body.disk) filtered.disk = req.body.disk;
    if (collectors.network && req.body.network) {
      filtered.network = {
        interfaces: req.body.network.interfaces.map((iface) => ({
          ...iface,
          ipv4: config?.includeIpAddresses === false ? '' : iface.ipv4,
        })),
      };
    }
    if (collectors.uptime && req.body.uptime) filtered.uptime = req.body.uptime;
    if (collectors.nginx && req.body.nginx) filtered.nginx = req.body.nginx;

    // Idempotent insert: ignore duplicate sampleId for same device
    let inserted = true;
    try {
      await MetricSample.create(filtered);
    } catch (err) {
      if (err.code === 11000) {
        inserted = false;
      } else {
        throw err;
      }
    }

    // Upsert approved systemd service states only
    if (collectors.systemd && Array.isArray(req.body.services)) {
      const approvedSet = new Set(config?.approvedServices || []);
      for (const svc of req.body.services) {
        if (!approvedSet.has(svc.serviceName)) continue;
        await ServiceState.findOneAndUpdate(
          { deviceId: req.device.deviceId, serviceName: svc.serviceName },
          {
            $set: {
              organizationId: req.device.organizationId,
              deviceRecordId: req.device._id,
              activeState: svc.activeState,
              subState: svc.subState,
              enabledState: svc.enabledState,
              pid: svc.pid,
              dataSource: 'REAL',
              observedAt: new Date(req.body.collectedAt),
            },
          },
          { upsert: true, new: true }
        );
      }
    }

    // Update device latest summary for fast overview queries
    const summaryUpdate = {
      lastHeartbeatAt: new Date(),
      lastTelemetryAt: new Date(),
    };
    if (filtered.cpu) summaryUpdate['latestSummary.cpuPercent'] = filtered.cpu.usagePercent;
    if (filtered.memory) {
      summaryUpdate['latestSummary.memoryPercent'] = filtered.memory.usagePercent;
      summaryUpdate['latestSummary.memoryUsedBytes'] = filtered.memory.usedBytes;
      summaryUpdate['latestSummary.memoryTotalBytes'] = filtered.memory.totalBytes;
    }
    if (filtered.disk && filtered.disk.filesystems.length > 0) {
      const maxDisk = Math.max(...filtered.disk.filesystems.map((f) => f.usagePercent));
      summaryUpdate['latestSummary.diskPercent'] = maxDisk;
    }
    if (filtered.uptime) {
      summaryUpdate['latestSummary.loadAvg1m'] = filtered.uptime.loadAvg1m;
      summaryUpdate['latestSummary.uptimeSeconds'] = filtered.uptime.seconds;
    }
    if (filtered.nginx) {
      summaryUpdate['latestSummary.nginxStatus'] = filtered.nginx.status;
    }

    await Device.updateOne({ _id: req.device._id }, { $set: summaryUpdate });

    // Threshold-based incident creation
    if (inserted) {
      const org = await Organization.findById(req.device.organizationId).select('settings');
      await evaluateMetricIncidents(req.device, filtered, org?.settings || {});
    }

    res.status(inserted ? 201 : 200).json({
      accepted: true,
      duplicate: !inserted,
      configVersion: config?.configVersion || 1,
    });
  })
);

agentRouter.post(
  '/commands/:commandId/result',
  validate(commandResultSchema),
  asyncHandler(async (req, res) => {
    const command = await Command.findOne({
      commandId: req.params.commandId,
      deviceId: req.device.deviceId,
      organizationId: req.device.organizationId,
    });

    if (!command) {
      throw new AppError('Command not found for this device', 404, 'COMMAND_NOT_FOUND');
    }

    if (['succeeded', 'failed', 'expired', 'rejected'].includes(command.status)) {
      throw new AppError('Command result already finalized', 409, 'COMMAND_ALREADY_FINAL');
    }

    command.status = req.body.status;
    if (req.body.status === 'executing') {
      command.executingAt = new Date();
    } else {
      command.completedAt = new Date();
      command.exitCode = req.body.exitCode ?? null;
      command.output = req.body.output || '';
      command.errorReason = req.body.errorReason || '';
    }
    await command.save();

    await recordAudit({
      organizationId: req.device.organizationId,
      actorType: 'agent',
      action: `command.${req.body.status}`,
      targetType: 'command',
      targetId: command.commandId,
      outcome: req.body.status === 'succeeded' ? 'success' : req.body.status === 'executing' ? 'success' : 'failure',
      severity: req.body.status === 'failed' || req.body.status === 'rejected' ? 'warning' : 'info',
      req,
      metadata: {
        deviceId: req.device.deviceId,
        serviceName: command.serviceName,
        operation: command.operation,
        exitCode: command.exitCode,
      },
    });

    res.json({ ok: true, status: command.status });
  })
);

async function evaluateMetricIncidents(device, sample, settings) {
  const checks = [];
  if (sample.cpu && sample.cpu.usagePercent >= (settings.cpuCriticalThreshold ?? 90)) {
    checks.push({
      type: 'cpu_high',
      severity: 'critical',
      title: `High CPU utilization on ${device.name} (${sample.cpu.usagePercent.toFixed(1)}%)`,
    });
  } else if (sample.cpu && sample.cpu.usagePercent >= (settings.cpuWarningThreshold ?? 75)) {
    checks.push({
      type: 'cpu_high',
      severity: 'warning',
      title: `Elevated CPU utilization on ${device.name} (${sample.cpu.usagePercent.toFixed(1)}%)`,
    });
  }
  if (sample.memory && sample.memory.usagePercent >= (settings.memoryCriticalThreshold ?? 92)) {
    checks.push({
      type: 'memory_high',
      severity: 'critical',
      title: `Critical memory usage on ${device.name} (${sample.memory.usagePercent.toFixed(1)}%)`,
    });
  }
  if (sample.nginx && sample.nginx.status === 'unreachable') {
    checks.push({
      type: 'nginx_degraded',
      severity: 'critical',
      title: `Nginx health check unreachable on ${device.name}`,
    });
  }

  for (const check of checks) {
    const existing = await Incident.findOne({
      deviceId: device.deviceId,
      type: check.type,
      status: { $in: ['open', 'acknowledged'] },
    });
    if (!existing) {
      await Incident.create({
        organizationId: device.organizationId,
        deviceRecordId: device._id,
        deviceId: device.deviceId,
        type: check.type,
        severity: check.severity,
        title: check.title,
        dataSource: 'REAL',
      });
    }
  }
}
