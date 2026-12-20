import { Router } from 'express';
import { AuditEvent } from '../models/AuditEvent.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

export const auditRouter = Router();
auditRouter.use(requireAuth);

auditRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 40));
    const action = String(req.query.action || '').trim();
    const outcome = String(req.query.outcome || '').trim();
    const search = String(req.query.search || '').trim();

    const filter = { organizationId: req.organizationId };
    if (action) filter.action = action;
    if (outcome) filter.outcome = outcome;
    if (search) {
      const rx = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      filter.$or = [{ action: rx }, { actorEmail: rx }, { targetId: rx }];
    }

    const [total, events] = await Promise.all([
      AuditEvent.countDocuments(filter),
      AuditEvent.find(filter)
        .sort({ occurredAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ]);

    res.json({
      events,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  })
);
