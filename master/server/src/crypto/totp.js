import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import { encryptSecret, decryptSecret } from './secrets.js';
import { env } from '../config/env.js';

const ISSUER = 'NEXUS';
const PERIOD = 30;
const DIGITS = 6;

export function generateTotpEnrollment(email) {
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: ISSUER,
    label: email,
    algorithm: 'SHA1',
    digits: DIGITS,
    period: PERIOD,
    secret,
  });

  const base32 = secret.base32;
  const encryptedSecret = encryptSecret(base32, env.totpEncryptionKeyHex, 'TOTP_ENCRYPTION_KEY');
  const provisioningUri = totp.toString();

  return {
    encryptedSecret,
    provisioningUri,
    issuer: ISSUER,
    digits: DIGITS,
    period: PERIOD,
    algorithm: 'SHA1',
  };
}

export async function generateQrDataUrl(provisioningUri) {
  return QRCode.toDataURL(provisioningUri, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#050B12',
      light: '#F5F7FA',
    },
  });
}

/**
 * Verifies an RFC 6238 TOTP token with step-replay prevention.
 * Returns { valid: boolean, step: number | null, reason?: string }.
 */
export function verifyTotpToken(encryptedSecret, token, lastUsedStep = null, window = 1) {
  const normalized = String(token || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) {
    return { valid: false, step: null, reason: 'invalid_format' };
  }

  let base32;
  try {
    base32 = decryptSecret(encryptedSecret, env.totpEncryptionKeyHex, 'TOTP_ENCRYPTION_KEY');
  } catch {
    return { valid: false, step: null, reason: 'decrypt_failed' };
  }

  const totp = new OTPAuth.TOTP({
    issuer: ISSUER,
    algorithm: 'SHA1',
    digits: DIGITS,
    period: PERIOD,
    secret: OTPAuth.Secret.fromBase32(base32),
  });

  const nowMs = Date.now();
  const delta = totp.validate({ token: normalized, window, timestamp: nowMs });
  if (delta === null) {
    return { valid: false, step: null, reason: 'invalid_or_expired' };
  }

  const currentStep = Math.floor(nowMs / 1000 / PERIOD) + delta;
  if (lastUsedStep !== null && lastUsedStep !== undefined && currentStep <= lastUsedStep) {
    return { valid: false, step: null, reason: 'replayed_code' };
  }

  return { valid: true, step: currentStep };
}

/**
 * Helper used exclusively in automated tests to generate a valid current token.
 */
export function computeTotpCodeForTest(encryptedSecret, timestampMs = Date.now()) {
  const base32 = decryptSecret(encryptedSecret, env.totpEncryptionKeyHex, 'TOTP_ENCRYPTION_KEY');
  const totp = new OTPAuth.TOTP({
    issuer: ISSUER,
    algorithm: 'SHA1',
    digits: DIGITS,
    period: PERIOD,
    secret: OTPAuth.Secret.fromBase32(base32),
  });
  return totp.generate({ timestamp: timestampMs });
}
