import { Router } from 'express';
import { Notification } from '../models/Notification.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const notifications = await Notification.find({
      organizationId: req.organizationId,
      $or: [{ userId: null }, { userId: req.user._id }],
    })
      .sort({ createdAt: -1 })
      .limit(30);
    res.json({ notifications });
  })
);

notificationsRouter.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    await Notification.updateOne(
      { _id: req.params.id, organizationId: req.organizationId },
      { $set: { readAt: new Date() } }
    );
    res.json({ ok: true });
  })
);
