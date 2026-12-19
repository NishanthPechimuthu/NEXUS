import crypto from 'node:crypto';

const GCM_IV_LENGTH = 12;
const GCM_TAG_LENGTH = 16;

function parseHexKey(hexKey, label) {
  if (typeof hexKey !== 'string' || !/^[0-9a-fA-F]{64}$/.test(hexKey)) {
    throw new Error(`${label} must be a 64-character hex string (32 bytes)`);
  }
  return Buffer.from(hexKey, 'hex');
}

export function encryptSecret(plaintext, hexKey, label = 'ENCRYPTION_KEY') {
  const key = parseHexKey(hexKey, label);
  const iv = crypto.randomBytes(GCM_IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: GCM_TAG_LENGTH });
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecret(envelope, hexKey, label = 'ENCRYPTION_KEY') {
  if (typeof envelope !== 'string' || !envelope.startsWith('v1:')) {
    throw new Error('Invalid encrypted secret format');
  }
  const parts = envelope.split(':');
  if (parts.length !== 4) {
    throw new Error('Malformed encrypted secret envelope');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = parseHexKey(hexKey, label);
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: GCM_TAG_LENGTH });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export function generateOpaqueToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

export function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function canonicalCommandPayload(cmd) {
  return JSON.stringify({
    commandId: cmd.commandId,
    deviceId: cmd.deviceId,
    organizationId: String(cmd.organizationId),
    serviceName: cmd.serviceName,
    operation: cmd.operation,
    issuedAt: new Date(cmd.issuedAt).toISOString(),
    expiresAt: new Date(cmd.expiresAt).toISOString(),
  });
}

export function signCommand(cmd, hmacSecretHex) {
  const payload = canonicalCommandPayload(cmd);
  return crypto
    .createHmac('sha256', Buffer.from(hmacSecretHex, 'utf8'))
    .update(payload, 'utf8')
    .digest('hex');
}

export function verifyCommandSignature(cmd, signatureHex, hmacSecretHex) {
  const expected = signCommand(cmd, hmacSecretHex);
  return timingSafeEqualHex(expected, signatureHex);
}

export function signAgentRequest({ method, path, timestamp, nonce, bodyString }, hmacSecret) {
  const bodyHash = sha256Hex(bodyString || '');
  const canonical = `${method.toUpperCase()}\n${path}\n${timestamp}\n${nonce}\n${bodyHash}`;
  return crypto.createHmac('sha256', String(hmacSecret)).update(canonical, 'utf8').digest('hex');
}

export function generateRecoveryCodes(count = 10) {
  const codes = [];
  for (let i = 0; i < count; i += 1) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return codes;
}

export function normalizeRecoveryCode(code) {
  return String(code || '').replace(/[^A-Fa-f0-9]/g, '').toUpperCase();
}
