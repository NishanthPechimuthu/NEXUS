import { AuditEvent } from '../models/AuditEvent.js';
import { logger } from './logger.js';

export async function recordAudit({
  organizationId = null,
  actorId = null,
  actorEmail = '',
  actorType = 'user',
  action,
  targetType = '',
  targetId = '',
  outcome = 'success',
  severity = 'info',
  req = null,
  metadata = {},
}) {
  try {
    const safeMetadata = logger.redact(metadata || {});
    await AuditEvent.create({
      organizationId: organizationId || null,
      actorId: actorId || null,
      actorEmail: actorEmail || '',
      actorType,
      action,
      targetType,
      targetId: String(targetId || ''),
      outcome,
      severity,
      ipAddress: req ? String(req.ip || req.socket?.remoteAddress || '').slice(0, 100) : '',
      userAgent: req ? String(req.get?.('user-agent') || '').slice(0, 300) : '',
      metadata: safeMetadata,
      occurredAt: new Date(),
    });
  } catch (err) {
    logger.error('Failed to record audit event', { action, error: err.message });
  }
}
