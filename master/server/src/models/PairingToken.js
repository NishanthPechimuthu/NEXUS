import mongoose from 'mongoose';

const pairingTokenSchema = new mongoose.Schema(
  {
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
    tokenHash: { type: String, required: true, unique: true },
    state: {
      type: String,
      enum: ['pending', 'consumed', 'expired', 'revoked'],
      default: 'pending',
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
    consumedFromIp: { type: String, default: '' },
    revokedAt: { type: Date, default: null },
    attemptCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// TTL removes stale tokens 24h after expiry so audit state remains briefly queryable
pairingTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86400 });

export const PairingToken = mongoose.model('PairingToken', pairingTokenSchema);
