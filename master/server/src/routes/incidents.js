import { Router } from 'express';
import { z } from 'zod';
import { Incident } from '../models/Incident.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { recordAudit } from '../services/audit.js';

export const incidentsRouter = Router();
incidentsRouter.use(requireAuth);

const statusSchema = z.object({
  status: z.enum(['acknowledged', 'resolved']),
});

incidentsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { organizationId: req.organizationId };
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.severity) filter.severity = String(req.query.severity);

    const incidents = await Incident.find(filter).sort({ createdAt: -1 }).limit(100);
    res.json({ incidents });
  })
);

incidentsRouter.patch(
  '/:id',
  requireRole('Owner', 'Admin', 'Operator'),
  validate(statusSchema),
  asyncHandler(async (req, res) => {
    const incident = await Incident.findOne({
      _id: req.params.id,
      organizationId: req.organizationId,
    });
    if (!incident) throw new AppError('Incident not found', 404, 'INCIDENT_NOT_FOUND');

    incident.status = req.body.status;
    if (req.body.status === 'acknowledged') {
      incident.acknowledgedBy = req.user._id;
      incident.acknowledgedAt = new Date();
    } else if (req.body.status === 'resolved') {
      incident.resolvedAt = new Date();
    }
    await incident.save();

    await recordAudit({
      organizationId: req.organizationId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: `incident.${req.body.status}`,
      targetType: 'incident',
      targetId: String(incident._id),
      outcome: 'success',
      severity: 'info',
      req,
      metadata: { deviceId: incident.deviceId, title: incident.title },
    });

    res.json({ incident });
  })
);
