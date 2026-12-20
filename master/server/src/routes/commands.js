import { Router } from 'express';
import { z } from 'zod';
import { Command, ALLOWED_OPERATIONS } from '../models/Command.js';
import { Device } from '../models/Device.js';
import { MonitoringConfiguration } from '../models/MonitoringConfiguration.js';
import { requireAuth, requireTotpStepUp } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  createAndDispatchCommand,
  expireStaleCommands,
  isValidServiceName,
} from '../services/commandService.js';

export const commandsRouter = Router();
commandsRouter.use(requireAuth);

const createCommandSchema = z.object({
  deviceId: z.string().min(4).max(64),
  serviceName: z.string().trim().refine(isValidServiceName, 'Invalid systemd service name'),
  operation: z.enum(ALLOWED_OPERATIONS),
  confirmed: z.boolean().refine((v) => v === true, 'Explicit confirmation is required'),
});

commandsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    await expireStaleCommands();

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 30));
    const filter = { organizationId: req.organizationId };
    if (req.query.deviceId) filter.deviceId = String(req.query.deviceId);
    if (req.query.status) filter.status = String(req.query.status);

    const [total, commands] = await Promise.all([
      Command.countDocuments(filter),
      Command.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('-signature'),
    ]);

    res.json({
      commands,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  })
);

commandsRouter.post(
  '/',
  (req, _res, next) => {
    const allowed = ['Owner', 'Admin'].includes(req.role) || (req.role === 'Operator' && req.membership.canExecuteServiceCommands);
    if (!allowed) {
      return next(
        new AppError(
          'Your role does not have permission to request service commands',
          403,
          'COMMAND_FORBIDDEN'
        )
      );
    }
    return next();
  },
  requireTotpStepUp,
  validate(createCommandSchema),
  asyncHandler(async (req, res) => {
    const { deviceId, serviceName, operation } = req.body;

    const device = await Device.findOne({
      deviceId,
      organizationId: req.organizationId,
    }).select('+hmacSecretEncrypted');

    if (!device) {
      throw new AppError('Device not found in this organization', 404, 'DEVICE_NOT_FOUND');
    }

    const monitoringConfig = await MonitoringConfiguration.findOne({
      deviceRecordId: device._id,
    });

    const command = await createAndDispatchCommand({
      device,
      monitoringConfig,
      serviceName,
      operation,
      user: req.user,
      req,
    });

    const safe = command.toObject();
    delete safe.signature;

    res.status(201).json({
      command: safe,
      note:
        command.deliveryChannel === 'ws'
          ? 'Command delivered over authenticated WebSocket; awaiting agent execution result.'
          : 'Command queued; agent will pick it up on its next authenticated poll before expiry.',
    });
  })
);

commandsRouter.get(
  '/:commandId',
  asyncHandler(async (req, res) => {
    await expireStaleCommands();
    const command = await Command.findOne({
      commandId: req.params.commandId,
      organizationId: req.organizationId,
    }).select('-signature');

    if (!command) throw new AppError('Command not found', 404, 'COMMAND_NOT_FOUND');
    res.json({ command });
  })
);
