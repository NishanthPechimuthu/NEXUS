import mongoose from 'mongoose';

const environmentSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 64 },
    slug: { type: String, required: true, lowercase: true, trim: true, maxlength: 64 },
    description: { type: String, default: '', maxlength: 280 },
    tier: {
      type: String,
      enum: ['development', 'testing', 'staging', 'production', 'sandbox', 'custom'],
      default: 'custom',
    },
    dataSource: { type: String, enum: ['REAL', 'SIMULATED'], default: 'REAL' },
  },
  { timestamps: true }
);

environmentSchema.index({ organizationId: 1, slug: 1 }, { unique: true });

export const Environment = mongoose.model('Environment', environmentSchema);
