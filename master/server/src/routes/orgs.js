import { Router } from 'express';
import { z } from 'zod';
import { Organization } from '../models/Organization.js';
import { Membership, ROLES } from '../models/Membership.js';
import { User } from '../models/User.js';
import { requireAuth, requireRole, requireTotpStepUp } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { recordAudit } from '../services/audit.js';
import { getCryptoStatusForApi } from '../crypto/pqProvider.js';

export const orgsRouter = Router();
orgsRouter.use(requireAuth);

const settingsSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  settings: z
    .object({
      heartbeatStaleSeconds: z.number().int().min(15).max(1800).optional(),
      heartbeatOfflineSeconds: z.number().int().min(30).max(3600).optional(),
      requireStepUpForStatus: z.boolean().optional(),
      cpuWarningThreshold: z.number().min(1).max(100).optional(),
      cpuCriticalThreshold: z.number().min(1).max(100).optional(),
      memoryWarningThreshold: z.number().min(1).max(100).optional(),
      memoryCriticalThreshold: z.number().min(1).max(100).optional(),
      diskWarningThreshold: z.number().min(1).max(100).optional(),
      diskCriticalThreshold: z.number().min(1).max(100).optional(),
    })
    .optional(),
});

const updateMemberSchema = z.object({
  role: z.enum(ROLES),
  canExecuteServiceCommands: z.boolean().optional(),
});

orgsRouter.get(
  '/current',
  asyncHandler(async (req, res) => {
    const members = await Membership.find({ organizationId: req.organizationId }).populate(
      'userId',
      'email name status lastLoginAt totpEnabled'
    );
    res.json({
      organization: {
        id: String(req.organization._id),
        name: req.organization.name,
        slug: req.organization.slug,
        isDemo: Boolean(req.organization.isDemo),
        settings: req.organization.settings,
      },
      members: members
        .filter((m) => m.userId)
        .map((m) => ({
          id: String(m._id),
          userId: String(m.userId._id),
          name: m.userId.name,
          email: m.userId.email,
          status: m.userId.status,
          totpEnabled: Boolean(m.userId.totpEnabled),
          lastLoginAt: m.userId.lastLoginAt,
          role: m.role,
          canExecuteServiceCommands: Boolean(m.canExecuteServiceCommands),
        })),
      cryptography: getCryptoStatusForApi(),
    });
  })
);

orgsRouter.patch(
  '/current',
  requireRole('Owner'),
  validate(settingsSchema),
  asyncHandler(async (req, res) => {
    const org = await Organization.findById(req.organizationId);
    if (!org) throw new AppError('Organization not found', 404, 'ORG_NOT_FOUND');

    if (req.body.name) org.name = req.body.name;
    if (req.body.settings) {
      org.settings = { ...org.settings.toObject(), ...req.body.settings };
    }
    await org.save();

    await recordAudit({
      organizationId: req.organizationId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: 'organization.updated',
      targetType: 'organization',
      targetId: String(org._id),
      outcome: 'success',
      severity: 'info',
      req,
      metadata: { updatedFields: Object.keys(req.body) },
    });

    res.json({
      organization: {
        id: String(org._id),
        name: org.name,
        slug: org.slug,
        isDemo: Boolean(org.isDemo),
        settings: org.settings,
      },
    });
  })
);

orgsRouter.patch(
  '/members/:membershipId',
  requireRole('Owner'),
  requireTotpStepUp,
  validate(updateMemberSchema),
  asyncHandler(async (req, res) => {
    const membership = await Membership.findOne({
      _id: req.params.membershipId,
      organizationId: req.organizationId,
    });
    if (!membership) throw new AppError('Member not found', 404, 'MEMBER_NOT_FOUND');

    membership.role = req.body.role;
    if (req.body.canExecuteServiceCommands !== undefined) {
      membership.canExecuteServiceCommands = req.body.canExecuteServiceCommands;
    }
    await membership.save();

    const targetUser = await User.findById(membership.userId).select('email');

    await recordAudit({
      organizationId: req.organizationId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: 'organization.member_role_updated',
      targetType: 'membership',
      targetId: String(membership._id),
      outcome: 'success',
      severity: 'warning',
      req,
      metadata: {
        targetEmail: targetUser?.email || '',
        newRole: membership.role,
        canExecuteServiceCommands: membership.canExecuteServiceCommands,
      },
    });

    res.json({
      member: {
        id: String(membership._id),
        role: membership.role,
        canExecuteServiceCommands: membership.canExecuteServiceCommands,
      },
    });
  })
);
