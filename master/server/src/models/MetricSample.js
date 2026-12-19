import mongoose from 'mongoose';

const metricSampleSchema = new mongoose.Schema(
  {
    sampleId: { type: String, required: true },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    deviceRecordId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Device',
      required: true,
    },
    deviceId: { type: String, required: true },
    collectedAt: { type: Date, required: true },
    receivedAt: { type: Date, default: Date.now },
    dataSource: { type: String, enum: ['REAL', 'SIMULATED'], default: 'REAL' },
    agentVersion: { type: String, default: '' },
    cpu: {
      usagePercent: { type: Number, min: 0, max: 100 },
      cores: { type: Number, min: 1 },
    },
    memory: {
      usedBytes: { type: Number, min: 0 },
      totalBytes: { type: Number, min: 0 },
      usagePercent: { type: Number, min: 0, max: 100 },
    },
    disk: {
      filesystems: [
        {
          mount: String,
          usedBytes: Number,
          totalBytes: Number,
          usagePercent: Number,
        },
      ],
    },
    network: {
      interfaces: [
        {
          name: String,
          rxBytes: Number,
          txBytes: Number,
          ipv4: String,
        },
      ],
    },
    uptime: {
      seconds: { type: Number, min: 0 },
      loadAvg1m: { type: Number, min: 0 },
      loadAvg5m: { type: Number, min: 0 },
      loadAvg15m: { type: Number, min: 0 },
    },
    nginx: {
      status: { type: String, enum: ['healthy', 'degraded', 'unreachable', 'unknown'] },
      httpStatus: { type: Number },
      responseMs: { type: Number },
      activeConnections: { type: Number },
    },
    collectorHealth: {
      type: Map,
      of: String,
      default: {},
    },
  },
  { timestamps: false }
);

// Idempotency: prevent duplicate samples for the same device
metricSampleSchema.index({ deviceId: 1, sampleId: 1 }, { unique: true });
metricSampleSchema.index({ organizationId: 1, deviceId: 1, collectedAt: -1 });
// Retention policy (default 30 days)
metricSampleSchema.index({ collectedAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });

export const MetricSample = mongoose.model('MetricSample', metricSampleSchema);
