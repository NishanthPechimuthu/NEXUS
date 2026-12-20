import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Organization } from '../models/Organization.js';
import { Membership } from '../models/Membership.js';
import { Environment } from '../models/Environment.js';
import { Session } from '../models/Session.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { validate } from '../middleware/validate.js';
import { authRateLimiter, otpRateLimiter } from '../middleware/rateLimit.js';
import {
  clearAuthCookies,
  REFRESH_COOKIE,
  requireAuth,
  setAuthCookies,
  signAccessToken,
} from '../middleware/auth.js';
import {
  generateOpaqueToken,
  generateRecoveryCodes,
  normalizeRecoveryCode,
  sha256Hex,
  timingSafeEqualHex,
} from '../crypto/secrets.js';
import { generateQrDataUrl, generateTotpEnrollment, verifyTotpToken } from '../crypto/totp.js';
import { sendSecurityAlertEmail, sendVerificationEmail } from '../services/email.js';
import { ensureDemoWorkspace } from '../services/demoSeed.js';
import { recordAudit } from '../services/audit.js';
import { env } from '../config/env.js';

export const authRouter = Router();

const signupSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must contain an uppercase letter')
    .regex(/[a-z]/, 'Password must contain a lowercase letter')
    .regex(/[0-9]/, 'Password must contain a digit'),
  organizationName: z.string().trim().min(2).max(100),
});

const verifyEmailSchema = z.object({
  token: z.string().min(20).max(200),
});

const enrollTotpSchema = z.object({
  enrollmentToken: z.string().min(20).max(200),
  totpCode: z.string().regex(/^\d{6}$/, 'Enter a 6-digit authenticator code'),
});

const loginSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128),
  totpCode: z.string().optional(),
  recoveryCode: z.string().optional(),
});

function slugify(input) {
  const base = String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'org'}-${crypto.randomBytes(3).toString('hex')}`;
}

async function createUserSession(user, organizationId, req) {
  const refreshToken = generateOpaqueToken(32);
  const refreshTokenHash = sha256Hex(refreshToken);
  const csrfToken = generateOpaqueToken(24);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

  const session = await Session.create({
    userId: user._id,
    organizationId,
    refreshTokenHash,
    csrfToken,
    userAgent: String(req.get?.('user-agent') || '').slice(0, 300),
    ipAddress: String(req.ip || '').slice(0, 100),
    expiresAt,
  });

  const accessToken = signAccessToken({
    sub: String(user._id),
    sid: String(session._id),
    orgId: String(organizationId),
  });

  return { session, accessToken, refreshToken, csrfToken };
}

authRouter.post(
  '/signup',
  authRateLimiter,
  validate(signupSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password, organizationName } = req.body;

    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppError('An account with that email already exists', 409, 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const emailVerificationToken = generateOpaqueToken(32);
    const emailVerificationTokenHash = sha256Hex(emailVerificationToken);
    const emailVerificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const enrollment = generateTotpEnrollment(email);

    const user = await User.create({
      name,
      email,
      passwordHash,
      status: 'pending_email',
      emailVerificationTokenHash,
      emailVerificationExpiresAt,
      totpEnabled: false,
      totpSecretEncrypted: enrollment.encryptedSecret,
    });

    const org = await Organization.create({
      name: organizationName,
      slug: slugify(organizationName),
      ownerId: user._id,
      isDemo: false,
    });

    user.defaultOrganizationId = org._id;
    await user.save();

    await Membership.create({
      userId: user._id,
      organizationId: org._id,
      role: 'Owner',
      canExecuteServiceCommands: true,
    });

    // Seed standard default environments
    const defaults = [
      { name: 'Development', slug: 'development', tier: 'development' },
      { name: 'Testing', slug: 'testing', tier: 'testing' },
      { name: 'Staging', slug: 'staging', tier: 'staging' },
      { name: 'Production', slug: 'production', tier: 'production' },
      { name: 'Sandbox', slug: 'sandbox', tier: 'sandbox' },
    ];
    await Environment.insertMany(
      defaults.map((d) => ({ ...d, organizationId: org._id, dataSource: 'REAL' }))
    );

    const emailResult = await sendVerificationEmail({
      to: email,
      name,
      verificationToken: emailVerificationToken,
    });

    const qrDataUrl = await generateQrDataUrl(enrollment.provisioningUri);

    await recordAudit({
      organizationId: org._id,
      actorId: user._id,
      actorEmail: email,
      action: 'auth.signup',
      targetType: 'user',
      targetId: String(user._id),
      outcome: 'success',
      severity: 'info',
      req,
      metadata: { emailDelivered: emailResult.delivered, smtpReason: emailResult.reason || null },
    });

    // Enrollment token allows completing mandatory TOTP verification without exposing user session early
    const enrollmentToken = generateOpaqueToken(24);
    await Session.create({
      userId: user._id,
      organizationId: org._id,
      refreshTokenHash: sha256Hex(`enroll:${enrollmentToken}`),
      csrfToken: 'enroll-only',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      userAgent: 'totp-enrollment',
    });

    res.status(201).json({
      message: emailResult.delivered
        ? 'Account created. Verify your email and complete mandatory TOTP setup to activate.'
        : 'Account created. SMTP is not configured in this environment; verify email once SMTP is enabled and complete mandatory TOTP setup.',
      user: user.toSafeJSON(),
      organization: { id: String(org._id), name: org.name, slug: org.slug },
      emailVerification: {
        delivered: emailResult.delivered,
        reason: emailResult.reason || null,
        // Returned strictly in non-production when SMTP is unconfigured so local testing works
        ...(!env.isProd && !emailResult.delivered ? { devVerificationToken: emailVerificationToken } : {}),
      },
      totpSetup: {
        enrollmentToken,
        provisioningUri: enrollment.provisioningUri,
        qrDataUrl,
        issuer: enrollment.issuer,
        period: enrollment.period,
        digits: enrollment.digits,
      },
    });
  })
);

async function verifyEmailToken(rawToken, req) {
  const tokenHash = sha256Hex(rawToken);
  const user = await User.findOne({
    emailVerificationTokenHash: tokenHash,
  }).select('+emailVerificationTokenHash +emailVerificationExpiresAt');

  if (!user) {
    throw new AppError('Invalid or already used verification token', 400, 'INVALID_VERIFICATION_TOKEN');
  }

  if (user.emailVerificationExpiresAt && user.emailVerificationExpiresAt < new Date()) {
    throw new AppError('Verification token has expired', 400, 'VERIFICATION_TOKEN_EXPIRED');
  }

  user.emailVerifiedAt = new Date();
  user.emailVerificationTokenHash = null;
  user.emailVerificationExpiresAt = null;
  if (user.status === 'pending_email') {
    user.status = user.totpEnabled ? 'active' : 'pending_totp';
  }
  await user.save();

  await recordAudit({
    organizationId: user.defaultOrganizationId,
    actorId: user._id,
    actorEmail: user.email,
    action: 'auth.email_verified',
    targetType: 'user',
    targetId: String(user._id),
    outcome: 'success',
    severity: 'info',
    req,
  });

  return {
    message: user.totpEnabled
      ? 'Email verified and account is now active.'
      : 'Email verified. Complete mandatory TOTP setup to activate your account.',
    user: user.toSafeJSON(),
  };
}

authRouter.get(
  '/verify-email',
  authRateLimiter,
  validate(verifyEmailSchema, 'query'),
  asyncHandler(async (req, res) => {
    const result = await verifyEmailToken(req.query.token, req);
    res.json(result);
  })
);

authRouter.post(
  '/verify-email',
  authRateLimiter,
  validate(verifyEmailSchema),
  asyncHandler(async (req, res) => {
    const result = await verifyEmailToken(req.body.token, req);
    res.json(result);
  })
);

authRouter.post(
  '/totp/verify-enrollment',
  otpRateLimiter,
  validate(enrollTotpSchema),
  asyncHandler(async (req, res) => {
    const { enrollmentToken, totpCode } = req.body;
    const enrollHash = sha256Hex(`enroll:${enrollmentToken}`);

    const enrollSession = await Session.findOne({
      refreshTokenHash: enrollHash,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    });

    if (!enrollSession) {
      throw new AppError('Enrollment session expired or invalid', 401, 'ENROLLMENT_INVALID');
    }

    const user = await User.findById(enrollSession.userId).select(
      '+totpSecretEncrypted +lastTotpStep +failedTotpAttempts +totpLockedUntil'
    );

    if (!user || !user.totpSecretEncrypted) {
      throw new AppError('No pending TOTP enrollment found', 404, 'ENROLLMENT_NOT_FOUND');
    }

    if (user.totpLockedUntil && user.totpLockedUntil > new Date()) {
      throw new AppError('Too many failed TOTP attempts. Try again later.', 429, 'TOTP_LOCKED');
    }

    const result = verifyTotpToken(user.totpSecretEncrypted, totpCode, user.lastTotpStep);
    if (!result.valid) {
      user.failedTotpAttempts = (user.failedTotpAttempts || 0) + 1;
      if (user.failedTotpAttempts >= 5) {
        user.totpLockedUntil = new Date(Date.now() + 5 * 60 * 1000);
        user.failedTotpAttempts = 0;
      }
      await user.save();

      await recordAudit({
        organizationId: user.defaultOrganizationId,
        actorId: user._id,
        actorEmail: user.email,
        action: 'auth.totp_enrollment_failed',
        targetType: 'user',
        targetId: String(user._id),
        outcome: 'failure',
        severity: 'warning',
        req,
        metadata: { reason: result.reason },
      });

      throw new AppError('Invalid or expired TOTP code', 400, 'TOTP_INVALID');
    }

    const plainRecoveryCodes = generateRecoveryCodes(10);
    user.recoveryCodes = plainRecoveryCodes.map((code) => ({
      codeHash: sha256Hex(normalizeRecoveryCode(code)),
      usedAt: null,
    }));
    user.totpEnabled = true;
    user.totpVerifiedAt = new Date();
    user.lastTotpStep = result.step;
    user.failedTotpAttempts = 0;
    user.totpLockedUntil = null;
    user.status = user.emailVerifiedAt ? 'active' : 'pending_email';
    await user.save();

    enrollSession.revokedAt = new Date();
    await enrollSession.save();

    await recordAudit({
      organizationId: user.defaultOrganizationId,
      actorId: user._id,
      actorEmail: user.email,
      action: 'auth.totp_enrolled',
      targetType: 'user',
      targetId: String(user._id),
      outcome: 'success',
      severity: 'info',
      req,
    });

    res.json({
      message:
        user.status === 'active'
          ? 'TOTP enabled and account activated. Save your recovery codes securely—they will not be shown again.'
          : 'TOTP verified. Verify your email address to complete account activation. Save your recovery codes securely.',
      user: user.toSafeJSON(),
      recoveryCodes: plainRecoveryCodes,
    });
  })
);

authRouter.post(
  '/login',
  authRateLimiter,
  otpRateLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password, totpCode, recoveryCode } = req.body;

    const user = await User.findOne({ email }).select(
      '+passwordHash +totpSecretEncrypted +lastTotpStep +failedTotpAttempts +totpLockedUntil +failedLoginAttempts +loginLockedUntil +recoveryCodes'
    );

    if (!user) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    if (user.loginLockedUntil && user.loginLockedUntil > new Date()) {
      throw new AppError('Account temporarily locked due to repeated failed sign-ins', 429, 'LOGIN_LOCKED');
    }

    const passwordOk = await bcrypt.compare(password, user.passwordHash);
    if (!passwordOk) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= 5) {
        user.loginLockedUntil = new Date(Date.now() + 10 * 60 * 1000);
        user.failedLoginAttempts = 0;
      }
      await user.save();

      await recordAudit({
        organizationId: user.defaultOrganizationId,
        actorId: user._id,
        actorEmail: user.email,
        action: 'auth.login_failed',
        targetType: 'user',
        targetId: String(user._id),
        outcome: 'failure',
        severity: 'warning',
        req,
        metadata: { reason: 'bad_password' },
      });
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    if (user.status === 'pending_email') {
      throw new AppError('Email verification must be completed before signing in', 403, 'EMAIL_NOT_VERIFIED');
    }

    if (user.status === 'pending_totp' || !user.totpEnabled) {
      throw new AppError('Mandatory TOTP enrollment must be completed before account activation', 403, 'TOTP_NOT_ENROLLED');
    }

    if (user.status !== 'active') {
      throw new AppError('Account is disabled', 403, 'ACCOUNT_DISABLED');
    }

    let usedRecovery = false;
    if (recoveryCode) {
      const normalizedHash = sha256Hex(normalizeRecoveryCode(recoveryCode));
      const matched = (user.recoveryCodes || []).find(
        (rc) => !rc.usedAt && timingSafeEqualHex(rc.codeHash, normalizedHash)
      );
      if (!matched) {
        await recordAudit({
          organizationId: user.defaultOrganizationId,
          actorId: user._id,
          actorEmail: user.email,
          action: 'auth.recovery_code_failed',
          targetType: 'user',
          targetId: String(user._id),
          outcome: 'denied',
          severity: 'warning',
          req,
        });
        throw new AppError('Invalid or already used recovery code', 401, 'INVALID_RECOVERY_CODE');
      }
      matched.usedAt = new Date();
      usedRecovery = true;
    } else {
      if (!totpCode) {
        throw new AppError('TOTP verification code is required', 401, 'TOTP_REQUIRED');
      }
      if (user.totpLockedUntil && user.totpLockedUntil > new Date()) {
        throw new AppError('TOTP verification temporarily locked', 429, 'TOTP_LOCKED');
      }
      const check = verifyTotpToken(user.totpSecretEncrypted, totpCode, user.lastTotpStep);
      if (!check.valid) {
        user.failedTotpAttempts = (user.failedTotpAttempts || 0) + 1;
        if (user.failedTotpAttempts >= 5) {
          user.totpLockedUntil = new Date(Date.now() + 5 * 60 * 1000);
          user.failedTotpAttempts = 0;
        }
        await user.save();

        await recordAudit({
          organizationId: user.defaultOrganizationId,
          actorId: user._id,
          actorEmail: user.email,
          action: 'auth.login_failed',
          targetType: 'user',
          targetId: String(user._id),
          outcome: 'denied',
          severity: 'warning',
          req,
          metadata: { reason: check.reason },
        });
        throw new AppError('Invalid, expired, or replayed TOTP code', 401, 'TOTP_INVALID');
      }
      user.lastTotpStep = check.step;
      user.failedTotpAttempts = 0;
      user.totpLockedUntil = null;
    }

    user.failedLoginAttempts = 0;
    user.loginLockedUntil = null;
    user.lastLoginAt = new Date();
    await user.save();

    const memberships = await Membership.find({ userId: user._id }).populate('organizationId');
    const activeMembership =
      memberships.find((m) => String(m.organizationId?._id) === String(user.defaultOrganizationId)) ||
      memberships[0];

    if (!activeMembership || !activeMembership.organizationId) {
      throw new AppError('No organization membership found for this user', 403, 'NO_ORGANIZATION');
    }

    const orgId = activeMembership.organizationId._id;
    const { accessToken, refreshToken, csrfToken } = await createUserSession(user, orgId, req);
    setAuthCookies(res, { accessToken, refreshToken, csrfToken });

    if (usedRecovery) {
      await sendSecurityAlertEmail({
        to: user.email,
        name: user.name,
        eventTitle: 'Recovery code used to sign in',
        eventDetails: 'A single-use recovery code was consumed to authenticate your NEXUS account.',
      });
    }

    await recordAudit({
      organizationId: orgId,
      actorId: user._id,
      actorEmail: user.email,
      action: usedRecovery ? 'auth.login_recovery_code' : 'auth.login_success',
      targetType: 'user',
      targetId: String(user._id),
      outcome: 'success',
      severity: usedRecovery ? 'warning' : 'info',
      req,
    });

    res.json({
      user: user.toSafeJSON(),
      csrfToken,
      activeOrganization: {
        id: String(activeMembership.organizationId._id),
        name: activeMembership.organizationId.name,
        slug: activeMembership.organizationId.slug,
        isDemo: Boolean(activeMembership.organizationId.isDemo),
        role: activeMembership.role,
        canExecuteServiceCommands: Boolean(activeMembership.canExecuteServiceCommands),
      },
      organizations: memberships.map((m) => ({
        id: String(m.organizationId._id),
        name: m.organizationId.name,
        slug: m.organizationId.slug,
        isDemo: Boolean(m.organizationId.isDemo),
        role: m.role,
        canExecuteServiceCommands: Boolean(m.canExecuteServiceCommands),
      })),
    });
  })
);

authRouter.get('/demo-status', (_req, res) => {
  res.json({ enabled: Boolean(env.ALLOW_DEMO_SEED) });
});

authRouter.post(
  '/demo-login',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    if (!env.ALLOW_DEMO_SEED) {
      throw new AppError('Demo login is disabled in this environment', 403, 'DEMO_DISABLED');
    }

    const { demoUser, demoOrg } = await ensureDemoWorkspace({ forceReseed: false });
    const memberships = await Membership.find({ userId: demoUser._id }).populate('organizationId');

    // Default to showcase user's org (read-only Viewer) if present, else demoOrg
    const showcaseMembership = memberships.find(
      (m) => m.organizationId && !m.organizationId.isDemo && m.role === 'Viewer'
    );
    const activeMembership =
      showcaseMembership ||
      memberships.find((m) => String(m.organizationId?._id) === String(demoOrg._id)) ||
      memberships[0];

    const orgId = activeMembership.organizationId._id;
    const { accessToken, refreshToken, csrfToken } = await createUserSession(demoUser, orgId, req);
    setAuthCookies(res, { accessToken, refreshToken, csrfToken });

    await recordAudit({
      organizationId: orgId,
      actorId: demoUser._id,
      actorEmail: demoUser.email,
      action: 'auth.demo_login',
      targetType: 'organization',
      targetId: String(orgId),
      outcome: 'success',
      severity: 'info',
      req,
      metadata: { role: activeMembership.role },
    });

    res.json({
      user: demoUser.toSafeJSON(),
      csrfToken,
      activeOrganization: {
        id: String(activeMembership.organizationId._id),
        name: activeMembership.organizationId.name,
        slug: activeMembership.organizationId.slug,
        isDemo: Boolean(activeMembership.organizationId.isDemo),
        role: activeMembership.role,
        canExecuteServiceCommands: false,
      },
      organizations: memberships
        .filter((m) => m.organizationId)
        .map((m) => ({
          id: String(m.organizationId._id),
          name: m.organizationId.name,
          slug: m.organizationId.slug,
          isDemo: Boolean(m.organizationId.isDemo),
          role: m.role,
          canExecuteServiceCommands: false,
        })),
    });
  })
);

authRouter.post(
  '/refresh',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const refreshToken = req.cookies?.[REFRESH_COOKIE];
    if (!refreshToken) {
      throw new AppError('No refresh token provided', 401, 'NO_REFRESH_TOKEN');
    }

    const tokenHash = sha256Hex(refreshToken);
    const session = await Session.findOne({ refreshTokenHash: tokenHash });
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      clearAuthCookies(res);
      throw new AppError('Refresh token invalid or expired', 401, 'REFRESH_INVALID');
    }

    const user = await User.findById(session.userId);
    if (!user || user.status !== 'active' || !user.totpEnabled) {
      session.revokedAt = new Date();
      await session.save();
      clearAuthCookies(res);
      throw new AppError('Account is not active', 403, 'ACCOUNT_INACTIVE');
    }

    // Rotate refresh token
    const nextRefresh = generateOpaqueToken(32);
    const nextCsrf = generateOpaqueToken(24);
    session.refreshTokenHash = sha256Hex(nextRefresh);
    session.csrfToken = nextCsrf;
    session.lastUsedAt = new Date();
    await session.save();

    const accessToken = signAccessToken({
      sub: String(user._id),
      sid: String(session._id),
      orgId: String(session.organizationId),
    });

    setAuthCookies(res, { accessToken, refreshToken: nextRefresh, csrfToken: nextCsrf });
    res.json({ refreshed: true, csrfToken: nextCsrf });
  })
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const refreshToken = req.cookies?.[REFRESH_COOKIE];
    if (refreshToken) {
      const tokenHash = sha256Hex(refreshToken);
      const session = await Session.findOne({ refreshTokenHash: tokenHash });
      if (session) {
        session.revokedAt = new Date();
        await session.save();
        await recordAudit({
          organizationId: session.organizationId,
          actorId: session.userId,
          action: 'auth.logout',
          targetType: 'session',
          targetId: String(session._id),
          outcome: 'success',
          severity: 'info',
          req,
        });
      }
    }
    clearAuthCookies(res);
    res.json({ message: 'Signed out successfully' });
  })
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const memberships = await Membership.find({ userId: req.user._id }).populate('organizationId');
    res.json({
      user: req.user.toSafeJSON(),
      csrfToken: req.session.csrfToken,
      activeOrganization: {
        id: String(req.organization._id),
        name: req.organization.name,
        slug: req.organization.slug,
        isDemo: Boolean(req.organization.isDemo),
        role: req.role,
        canExecuteServiceCommands: Boolean(req.membership.canExecuteServiceCommands),
        settings: req.organization.settings,
      },
      organizations: memberships
        .filter((m) => m.organizationId)
        .map((m) => ({
          id: String(m.organizationId._id),
          name: m.organizationId.name,
          slug: m.organizationId.slug,
          isDemo: Boolean(m.organizationId.isDemo),
          role: m.role,
          canExecuteServiceCommands: Boolean(m.canExecuteServiceCommands),
        })),
    });
  })
);

authRouter.get(
  '/sessions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const sessions = await Session.find({
      userId: req.user._id,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
      userAgent: { $ne: 'totp-enrollment' },
    })
      .sort({ lastUsedAt: -1 })
      .select('_id userAgent ipAddress lastUsedAt createdAt expiresAt');

    res.json({
      sessions: sessions.map((s) => ({
        id: String(s._id),
        isCurrent: String(s._id) === String(req.session._id),
        userAgent: s.userAgent,
        ipAddress: s.ipAddress,
        lastUsedAt: s.lastUsedAt,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
      })),
    });
  })
);

authRouter.delete(
  '/sessions/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const session = await Session.findOne({ _id: req.params.id, userId: req.user._id });
    if (!session) throw new AppError('Session not found', 404, 'SESSION_NOT_FOUND');
    session.revokedAt = new Date();
    await session.save();
    await recordAudit({
      organizationId: req.organizationId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: 'auth.session_revoked',
      targetType: 'session',
      targetId: String(session._id),
      outcome: 'success',
      severity: 'info',
      req,
    });
    res.json({ message: 'Session revoked' });
  })
);
