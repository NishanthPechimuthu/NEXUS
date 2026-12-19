import mongoose from 'mongoose';

const serviceStateSchema = new mongoose.Schema(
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
    },
    deviceId: { type: String, required: true },
    serviceName: { type: String, required: true, trim: true, maxlength: 128 },
    activeState: {
      type: String,
      enum: ['active', 'inactive', 'failed', 'activating', 'deactivating', 'reloading', 'unknown'],
      default: 'unknown',
    },
    subState: { type: String, default: 'unknown', maxlength: 64 },
    enabledState: { type: String, default: 'unknown', maxlength: 64 },
    pid: { type: Number, default: null },
    dataSource: { type: String, enum: ['REAL', 'SIMULATED'], default: 'REAL' },
    observedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

serviceStateSchema.index({ deviceId: 1, serviceName: 1 }, { unique: true });
serviceStateSchema.index({ organizationId: 1, activeState: 1 });

export const ServiceState = mongoose.model('ServiceState', serviceStateSchema);
