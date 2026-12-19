import mongoose from 'mongoose';

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 80 },
    isDemo: { type: Boolean, default: false, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    settings: {
      heartbeatStaleSeconds: { type: Number, default: 45, min: 15, max: 1800 },
      heartbeatOfflineSeconds: { type: Number, default: 90, min: 30, max: 3600 },
      requireStepUpForStatus: { type: Boolean, default: false },
      cpuWarningThreshold: { type: Number, default: 75, min: 1, max: 100 },
      cpuCriticalThreshold: { type: Number, default: 90, min: 1, max: 100 },
      memoryWarningThreshold: { type: Number, default: 80, min: 1, max: 100 },
      memoryCriticalThreshold: { type: Number, default: 92, min: 1, max: 100 },
      diskWarningThreshold: { type: Number, default: 80, min: 1, max: 100 },
      diskCriticalThreshold: { type: Number, default: 92, min: 1, max: 100 },
    },
  },
  { timestamps: true }
);

export const Organization = mongoose.model('Organization', organizationSchema);
