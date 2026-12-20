import { Router } from 'express';
import { z } from 'zod';
import { Environment } from '../models/Environment.js';
import { Device } from '../models/Device.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { recordAudit } from '../services/audit.js';

export const environmentsRouter = Router();
environmentsRouter.use(requireAuth);

const createEnvSchema = z.object({
  name: z.string().trim().min(2).max(64),
  description: z.string().trim().max(280).optional().default(''),
  tier: z
    .enum(['development', 'testing', 'staging', 'production', 'sandbox', 'custom'])
    .optional()
    .default('custom'),
});

const updateEnvSchema = createEnvSchema.partial();

function toSlug(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

environmentsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '').trim();
    const tier = String(req.query.tier || '').trim();
    const sortBy = ['name', 'createdAt', 'tier'].includes(req.query.sortBy)
      ? req.query.sortBy
      : 'name';
    const sortDir = req.query.sortDir === 'desc' ? -1 : 1;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));

    const filter = { organizationId: req.organizationId };
    if (search) {
      filter.$or = [
        { name: { $regex: escapeRegex(search), $options: 'i' } },
        { description: { $regex: escapeRegex(search), $options: 'i' } },
      ];
    }
    if (tier) filter.tier = tier;

    const [total, items, deviceCounts] = await Promise.all([
      Environment.countDocuments(filter),
      Environment.find(filter)
        .sort({ [sortBy]: sortDir })
        .skip((page - 1) * limit)
        .limit(limit),
      Device.aggregate([
        { $match: { organizationId: req.organization._id } },
        { $group: { _id: '$environmentId', count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map(deviceCounts.map((c) => [String(c._id), c.count]));

    res.json({
      environments: items.map((envDoc) => ({
        id: String(envDoc._id),
        name: envDoc.name,
        slug: envDoc.slug,
        description: envDoc.description,
        tier: envDoc.tier,
        dataSource: envDoc.dataSource,
        deviceCount: countMap.get(String(envDoc._id)) || 0,
        createdAt: envDoc.createdAt,
      })),
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  })
);

environmentsRouter.post(
  '/',
  requireRole('Owner', 'Admin'),
  validate(createEnvSchema),
  asyncHandler(async (req, res) => {
    const slug = toSlug(req.body.name);
    if (!slug) throw new AppError('Invalid environment name', 400, 'INVALID_NAME');

    const created = await Environment.create({
      organizationId: req.organizationId,
      name: req.body.name,
      slug,
      description: req.body.description,
      tier: req.body.tier,
      dataSource: req.organization.isDemo ? 'SIMULATED' : 'REAL',
    });

    await recordAudit({
      organizationId: req.organizationId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: 'environment.created',
      targetType: 'environment',
      targetId: String(created._id),
      outcome: 'success',
      severity: 'info',
      req,
      metadata: { name: created.name, tier: created.tier },
    });

    res.status(201).json({
      environment: {
        id: String(created._id),
        name: created.name,
        slug: created.slug,
        description: created.description,
        tier: created.tier,
        dataSource: created.dataSource,
        deviceCount: 0,
        createdAt: created.createdAt,
      },
    });
  })
);

environmentsRouter.patch(
  '/:id',
  requireRole('Owner', 'Admin'),
  validate(updateEnvSchema),
  asyncHandler(async (req, res) => {
    const envDoc = await Environment.findOne({
      _id: req.params.id,
      organizationId: req.organizationId,
    });
    if (!envDoc) throw new AppError('Environment not found', 404, 'ENV_NOT_FOUND');

    if (req.body.name) {
      envDoc.name = req.body.name;
      envDoc.slug = toSlug(req.body.name);
    }
    if (req.body.description !== undefined) envDoc.description = req.body.description;
    if (req.body.tier) envDoc.tier = req.body.tier;
    await envDoc.save();

    res.json({
      environment: {
        id: String(envDoc._id),
        name: envDoc.name,
        slug: envDoc.slug,
        description: envDoc.description,
        tier: envDoc.tier,
        dataSource: envDoc.dataSource,
      },
    });
  })
);

environmentsRouter.delete(
  '/:id',
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req, res) => {
    const assigned = await Device.countDocuments({
      organizationId: req.organizationId,
      environmentId: req.params.id,
    });
    if (assigned > 0) {
      throw new AppError(
        `Cannot delete environment while ${assigned} device(s) are assigned to it`,
        409,
        'ENV_IN_USE'
      );
    }
    const deleted = await Environment.findOneAndDelete({
      _id: req.params.id,
      organizationId: req.organizationId,
    });
    if (!deleted) throw new AppError('Environment not found', 404, 'ENV_NOT_FOUND');

    await recordAudit({
      organizationId: req.organizationId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: 'environment.deleted',
      targetType: 'environment',
      targetId: String(deleted._id),
      outcome: 'success',
      severity: 'warning',
      req,
      metadata: { name: deleted.name },
    });

    res.json({ message: 'Environment deleted' });
  })
);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
