import mongoose from 'mongoose';

const deviceSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true, unique: true, index: true },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    environmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Environment',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    hostname: { type: String, default: '', trim: true, maxlength: 253 },
    tags: { type: [String], default: [] },
    pairingState: {
      type: String,
      enum: ['pending', 'paired', 'expired', 'revoked'],
      default: 'pending',
      index: true,
    },
    credentialHash: { type: String, default: null, select: false },
    credentialVersion: { type: Number, default: 0 },
    hmacSecretEncrypted: { type: String, default: null, select: false },
    pairedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, default: '' },
    osName: { type: String, default: '' },
    osVersion: { type: String, default: '' },
    arch: { type: String, default: '' },
    agentVersion: { type: String, default: '' },
    primaryIp: { type: String, default: '' },
    lastHeartbeatAt: { type: Date, default: null, index: true },
    lastTelemetryAt: { type: Date, default: null },
    wsConnected: { type: Boolean, default: false },
    dataSource: { type: String, enum: ['REAL', 'SIMULATED'], default: 'REAL', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    lastSeenNonces: { type: [String], default: [], select: false },
    recentRequests: {
      type: [
        {
          timestamp: { type: Date, default: Date.now },
          protocol: { type: String, default: 'HTTPS' },
          method: { type: String, default: 'POST' },
          path: { type: String, default: '' },
          remoteIp: { type: String, default: '' },
        },
      ],
      default: [],
    },
    latestSummary: {
      cpuPercent: { type: Number, default: null },
      memoryPercent: { type: Number, default: null },
      memoryUsedBytes: { type: Number, default: null },
      memoryTotalBytes: { type: Number, default: null },
      diskPercent: { type: Number, default: null },
      loadAvg1m: { type: Number, default: null },
      uptimeSeconds: { type: Number, default: null },
      nginxStatus: { type: String, default: null },
    },
  },
  { timestamps: true }
);

deviceSchema.index({ organizationId: 1, environmentId: 1, pairingState: 1 });
deviceSchema.index({ organizationId: 1, name: 1 });

export const Device = mongoose.model('Device', deviceSchema);
