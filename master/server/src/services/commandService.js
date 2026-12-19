import crypto from 'node:crypto';
import { Command, ALLOWED_OPERATIONS } from '../models/Command.js';
import { decryptSecret, signCommand } from '../crypto/secrets.js';
import { env } from '../config/env.js';
import { pushCommandToAgent } from './wsHub.js';
import { recordAudit } from './audit.js';

export const SERVICE_NAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._@-]{0,120}$/;

export function isValidServiceName(name) {
  return typeof name === 'string' && SERVICE_NAME_REGEX.test(name) && !name.includes('..');
}

export async function createAndDispatchCommand({
  device,
  monitoringConfig,
  serviceName,
  operation,
  user,
  req,
}) {
  if (!ALLOWED_OPERATIONS.includes(operation)) {
    const err = new Error(`Operation "${operation}" is not permitted`);
    err.statusCode = 400;
    throw err;
  }

  if (!isValidServiceName(serviceName)) {
    const err = new Error('Invalid systemd service name');
    err.statusCode = 400;
    throw err;
  }

  if (device.dataSource === 'SIMULATED') {
    const err = new Error('Real administrative commands cannot run on SIMULATED demo devices');
    err.statusCode = 403;
    throw err;
  }

  if (device.pairingState !== 'paired') {
    const err = new Error(`Device is not paired (current state: ${device.pairingState})`);
    err.statusCode = 409;
    throw err;
  }

  const approved = monitoringConfig?.approvedServices || [];
  if (!approved.includes(serviceName)) {
    const err = new Error(`Service "${serviceName}" is not in the device's approved service allowlist`);
    err.statusCode = 403;
    throw err;
  }

  if (operation !== 'status' && !monitoringConfig?.allowServiceControl) {
    const err = new Error('Service control operations (start/stop/restart) are disabled for this device');
    err.statusCode = 403;
    throw err;
  }

  if (!device.hmacSecretEncrypted) {
    const err = new Error('Device signing material is missing; re-pair or rotate credentials');
    err.statusCode = 409;
    throw err;
  }

  const hmacSecret = decryptSecret(
    device.hmacSecretEncrypted,
    env.deviceSecretEncryptionKeyHex,
    'DEVICE_SECRET_ENCRYPTION_KEY'
  );

  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + env.COMMAND_TTL_SECONDS * 1000);
  const commandId = `cmd_${crypto.randomBytes(12).toString('hex')}`;

  const signature = signCommand(
    {
      commandId,
      deviceId: device.deviceId,
      organizationId: device.organizationId,
      serviceName,
      operation,
      issuedAt,
      expiresAt,
    },
    hmacSecret
  );

  const command = await Command.create({
    commandId,
    organizationId: device.organizationId,
    deviceRecordId: device._id,
    deviceId: device.deviceId,
    serviceName,
    operation,
    status: 'queued',
    requestedBy: user._id,
    requestedByEmail: user.email,
    stepUpVerifiedAt: new Date(),
    signature,
    issuedAt,
    expiresAt,
  });

  const envelope = {
    commandId: command.commandId,
    deviceId: command.deviceId,
    organizationId: String(command.organizationId),
    serviceName: command.serviceName,
    operation: command.operation,
    issuedAt: command.issuedAt.toISOString(),
    expiresAt: command.expiresAt.toISOString(),
    signature: command.signature,
  };

  const pushed = pushCommandToAgent(device.deviceId, envelope);
  if (pushed) {
    command.status = 'delivered';
    command.deliveredAt = new Date();
    command.deliveryChannel = 'ws';
    await command.save();
  }

  await recordAudit({
    organizationId: device.organizationId,
    actorId: user._id,
    actorEmail: user.email,
    action: 'command.created',
    targetType: 'command',
    targetId: command.commandId,
    outcome: 'success',
    severity: operation === 'status' ? 'info' : 'warning',
    req,
    metadata: {
      deviceId: device.deviceId,
      serviceName,
      operation,
      deliveryChannel: command.deliveryChannel,
      expiresAt: command.expiresAt.toISOString(),
    },
  });

  return command;
}

export async function expireStaleCommands(deviceId = null) {
  const filter = {
    status: { $in: ['queued', 'delivered'] },
    expiresAt: { $lt: new Date() },
  };
  if (deviceId) filter.deviceId = deviceId;

  await Command.updateMany(filter, {
    $set: {
      status: 'expired',
      errorReason: 'Command expired before agent reported execution result',
      completedAt: new Date(),
    },
  });
}
