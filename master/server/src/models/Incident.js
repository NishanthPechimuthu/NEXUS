import mongoose from 'mongoose';

const incidentSchema = new mongoose.Schema(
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
    type: {
      type: String,
      enum: ['heartbeat_offline', 'cpu_high', 'memory_high', 'disk_high', 'service_failed', 'nginx_degraded', 'command_failed'],
      required: true,
    },
    severity: { type: String, enum: ['warning', 'critical'], required: true, index: true },
    status: { type: String, enum: ['open', 'acknowledged', 'resolved'], default: 'open', index: true },
    title: { type: String, required: true, maxlength: 160 },
    details: { type: String, default: '', maxlength: 1000 },
    dataSource: { type: String, enum: ['REAL', 'SIMULATED'], default: 'REAL' },
    acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    acknowledgedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

incidentSchema.index({ organizationId: 1, status: 1, severity: 1, createdAt: -1 });

export const Incident = mongoose.model('Incident', incidentSchema);
