import mongoose from 'mongoose';

export const ROLES = ['Owner', 'Admin', 'Operator', 'Viewer'];

const membershipSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    role: { type: String, enum: ROLES, required: true, default: 'Viewer' },
    canExecuteServiceCommands: { type: Boolean, default: false },
  },
  { timestamps: true }
);

membershipSchema.index({ userId: 1, organizationId: 1 }, { unique: true });

export const Membership = mongoose.model('Membership', membershipSchema);
