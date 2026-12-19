import mongoose from 'mongoose';

const auditEventSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
      index: true,
    },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorEmail: { type: String, default: '' },
    actorType: { type: String, enum: ['user', 'agent', 'system'], default: 'user' },
    action: { type: String, required: true, index: true, maxlength: 100 },
    targetType: { type: String, default: '', maxlength: 64 },
    targetId: { type: String, default: '', maxlength: 128 },
    outcome: { type: String, enum: ['success', 'failure', 'denied'], default: 'success' },
    severity: { type: String, enum: ['info', 'warning', 'critical'], default: 'info' },
    ipAddress: { type: String, default: '', maxlength: 100 },
    userAgent: { type: String, default: '', maxlength: 300 },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    occurredAt: { type: Date, default: Date.now, index: true },
  },
  {
    timestamps: false,
    strict: true,
  }
);

auditEventSchema.index({ organizationId: 1, occurredAt: -1 });
auditEventSchema.index({ action: 1, occurredAt: -1 });

// Append-only guard against accidental application-level mutation
auditEventSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany'], function blockMutation(next) {
  next(new Error('AuditEvent records are append-only and cannot be modified or deleted.'));
});

export const AuditEvent = mongoose.model('AuditEvent', auditEventSchema);
