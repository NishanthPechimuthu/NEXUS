import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Membership } from '../models/Membership.js';
import { Organization } from '../models/Organization.js';
import { Session } from '../models/Session.js';
import { AppError } from './errorHandler.js';
import { timingSafeEqualHex } from '../crypto/secrets.js';
import { verifyTotpToken } from '../crypto/totp.js';
import { recordAudit } from '../services/audit.js';

export const ACCESS_COOKIE = 'nexus_access';
export const REFRESH_COOKIE = 'nexus_refresh';
export const CSRF_COOKIE = 'nexus_csrf';

export function signAccessToken(payload) {
  return jwt.sign(payload, env.jwtAccessSecret, { expiresIn: env.JWT_ACCESS_TTL });
}

export function setAuthCookies(res, { accessToken, refreshToken, csrfToken }) {
  const base = {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    path: '/',
  };

  res.cookie(ACCESS_COOKIE, accessToken, {
    ...base,
    maxAge: 15 * 60 * 1000,
  });

  if (refreshToken) {
    res.cookie(REFRESH_COOKIE, refreshToken, {
      ...base,
      maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
      path: '/api/auth',
    });
  }

  if (csrfToken) {
    res.cookie(CSRF_COOKIE, csrfToken, {
      httpOnly: false,
      secure: env.isProd,
      sameSite: env.isProd ? 'none' : 'lax',
      path: '/',
      maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    });
  }
}

export function clearAuthCookies(res) {
  const opts = {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    path: '/',
  };
  res.clearCookie(ACCESS_COOKIE, opts);
  res.clearCookie(REFRESH_COOKIE, { ...opts, path: '/api/auth' });
  res.clearCookie(CSRF_COOKIE, { ...opts, httpOnly: false });
}

export function requireCsrf(req, _res, next) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) return next();

  // Bearer token API callers are not vulnerable to cookie CSRF
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) return next();

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.headers['x-csrf-token'];
  if (!cookieToken || !headerToken || !timingSafeEqualHex(String(cookieToken), String(headerToken))) {
    return next(new AppError('Invalid or missing CSRF token', 403, 'CSRF_INVALID'));
  }
  return next();
}

export async function requireAuth(req, _res, next) {
  try {
    let token = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (req.cookies?.[ACCESS_COOKIE]) {
      token = req.cookies[ACCESS_COOKIE];
    }

    if (!token) {
      return next(new AppError('Authentication required', 401, 'UNAUTHENTICATED'));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.jwtAccessSecret);
    } catch {
      return next(new AppError('Access token expired or invalid', 401, 'TOKEN_INVALID'));
    }

    const session = await Session.findById(decoded.sid);
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      return next(new AppError('Session has been revoked or expired', 401, 'SESSION_REVOKED'));
    }

    const user = await User.findById(decoded.sub);
    if (!user || user.status !== 'active' || !user.totpEnabled) {
      return next(new AppError('Account is not active', 403, 'ACCOUNT_INACTIVE'));
    }

    req.user = user;
    req.session = session;
    req.organizationId = decoded.orgId || (user.defaultOrganizationId ? String(user.defaultOrganizationId) : null);

    // Allow header-based org switching only when user holds valid membership
    const requestedOrgId = req.headers['x-organization-id'];
    if (requestedOrgId && typeof requestedOrgId === 'string') {
      req.organizationId = requestedOrgId;
    }

    if (!req.organizationId) {
      return next(new AppError('No organization selected', 400, 'ORG_REQUIRED'));
    }

    const membership = await Membership.findOne({
      userId: user._id,
      organizationId: req.organizationId,
    });

    if (!membership) {
      return next(new AppError('Access denied for this organization', 403, 'ORG_FORBIDDEN'));
    }

    const organization = await Organization.findById(req.organizationId);
    if (!organization) {
      return next(new AppError('Organization not found', 404, 'ORG_NOT_FOUND'));
    }

    req.membership = membership;
    req.organization = organization;
    req.role = membership.role;
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.role || !allowedRoles.includes(req.role)) {
      return next(
        new AppError(
          `Insufficient permissions. Required role: ${allowedRoles.join(' or ')}`,
          403,
          'FORBIDDEN'
        )
      );
    }
    return next();
  };
}

/**
 * Verifies a fresh TOTP step-up code submitted with a sensitive request.
 * Uses X-TOTP-Code header or req.body.totpCode.
 */
export async function requireTotpStepUp(req, _res, next) {
  try {
    const code = req.headers['x-totp-code'] || req.body?.totpCode;
    if (!code) {
      return next(new AppError('Fresh TOTP verification code is required for this action', 428, 'TOTP_REQUIRED'));
    }

    const userWithSecret = await User.findById(req.user._id).select(
      '+totpSecretEncrypted +lastTotpStep +failedTotpAttempts +totpLockedUntil'
    );

    if (!userWithSecret || !userWithSecret.totpSecretEncrypted) {
      return next(new AppError('TOTP is not configured on this account', 403, 'TOTP_NOT_CONFIGURED'));
    }

    if (userWithSecret.totpLockedUntil && userWithSecret.totpLockedUntil > new Date()) {
      return next(new AppError('TOTP verification temporarily locked due to repeated failures', 429, 'TOTP_LOCKED'));
    }

    const check = verifyTotpToken(
      userWithSecret.totpSecretEncrypted,
      code,
      userWithSecret.lastTotpStep
    );

    if (!check.valid) {
      userWithSecret.failedTotpAttempts = (userWithSecret.failedTotpAttempts || 0) + 1;
      if (userWithSecret.failedTotpAttempts >= 5) {
        userWithSecret.totpLockedUntil = new Date(Date.now() + 5 * 60 * 1000);
        userWithSecret.failedTotpAttempts = 0;
      }
      await userWithSecret.save();

      await recordAudit({
        organizationId: req.organizationId,
        actorId: req.user._id,
        actorEmail: req.user.email,
        action: 'auth.step_up_failed',
        targetType: 'user',
        targetId: String(req.user._id),
        outcome: 'denied',
        severity: 'warning',
        req,
        metadata: { reason: check.reason },
      });

      const msg =
        check.reason === 'replayed_code'
          ? 'This TOTP code was already used. Wait for the next 30-second code.'
          : 'Invalid or expired TOTP code';
      return next(new AppError(msg, 403, 'TOTP_INVALID'));
    }

    userWithSecret.lastTotpStep = check.step;
    userWithSecret.failedTotpAttempts = 0;
    userWithSecret.totpLockedUntil = null;
    await userWithSecret.save();

    req.stepUpVerified = true;
    return next();
  } catch (err) {
    return next(err);
  }
}
