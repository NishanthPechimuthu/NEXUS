import mongoose from 'mongoose';

const recoveryCodeSchema = new mongoose.Schema(
  {
    codeHash: { type: String, required: true },
    usedAt: { type: Date, default: null },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    status: {
      type: String,
      enum: ['pending_email', 'pending_totp', 'active', 'disabled'],
      default: 'pending_email',
      index: true,
    },
    emailVerifiedAt: { type: Date, default: null },
    emailVerificationTokenHash: { type: String, default: null, select: false },
    emailVerificationExpiresAt: { type: Date, default: null, select: false },
    totpEnabled: { type: Boolean, default: false },
    totpSecretEncrypted: { type: String, default: null, select: false },
    totpVerifiedAt: { type: Date, default: null },
    lastTotpStep: { type: Number, default: null, select: false },
    failedTotpAttempts: { type: Number, default: 0, select: false },
    totpLockedUntil: { type: Date, default: null, select: false },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    loginLockedUntil: { type: Date, default: null, select: false },
    recoveryCodes: { type: [recoveryCodeSchema], default: [], select: false },
    defaultOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    lastLoginAt: { type: Date, default: null },
    isDemoUser: { type: Boolean, default: false },
  },
  { timestamps: true }
);

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: String(this._id),
    email: this.email,
    name: this.name,
    status: this.status,
    emailVerified: Boolean(this.emailVerifiedAt),
    totpEnabled: Boolean(this.totpEnabled),
    defaultOrganizationId: this.defaultOrganizationId ? String(this.defaultOrganizationId) : null,
    lastLoginAt: this.lastLoginAt,
    isDemoUser: Boolean(this.isDemoUser),
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model('User', userSchema);
