import mongoose from 'mongoose';

export const ALLOWED_OPERATIONS = ['status', 'start', 'stop', 'restart'];
export const COMMAND_STATUSES = [
  'queued',
  'delivered',
  'executing',
  'succeeded',
  'failed',
  'expired',
  'rejected',
];

const commandSchema = new mongoose.Schema(
  {
    commandId: { type: String, required: true, unique: true, index: true },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    deviceRecordId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Device',
      required: true,
      index: true,
    },
    deviceId: { type: String, required: true, index: true },
    serviceName: { type: String, required: true, trim: true, maxlength: 128 },
    operation: { type: String, enum: ALLOWED_OPERATIONS, required: true },
    status: { type: String, enum: COMMAND_STATUSES, default: 'queued', index: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    requestedByEmail: { type: String, default: '' },
    stepUpVerifiedAt: { type: Date, default: null },
    signature: { type: String, required: true },
    issuedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: true },
    deliveredAt: { type: Date, default: null },
    executingAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    exitCode: { type: Number, default: null },
    output: { type: String, default: '', maxlength: 4096 },
    errorReason: { type: String, default: '', maxlength: 512 },
    deliveryChannel: { type: String, enum: ['ws', 'poll', 'none'], default: 'none' },
  },
  { timestamps: true }
);

commandSchema.index({ organizationId: 1, createdAt: -1 });
commandSchema.index({ deviceId: 1, status: 1, expiresAt: 1 });

export const Command = mongoose.model('Command', commandSchema);
