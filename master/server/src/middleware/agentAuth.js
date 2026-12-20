import { Device } from '../models/Device.js';
import { AppError } from './errorHandler.js';
import { decryptSecret, sha256Hex, signAgentRequest, timingSafeEqualHex } from '../crypto/secrets.js';
import { env } from '../config/env.js';

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
const NONCE_CACHE_SIZE = 50;

export async function requireAgentAuth(req, _res, next) {
  try {
    const deviceId = req.headers['x-nexus-device-id'];
    const authHeader = req.headers.authorization || '';
    const credential = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!deviceId || !credential) {
      return next(new AppError('Missing agent authentication credentials', 401, 'AGENT_UNAUTHENTICATED'));
    }

    const device = await Device.findOne({ deviceId }).select(
      '+credentialHash +hmacSecretEncrypted +lastSeenNonces'
    );

    if (!device || device.pairingState !== 'paired' || !device.credentialHash) {
      return next(new AppError('Device is not paired or has been revoked', 403, 'AGENT_UNAUTHORIZED'));
    }

    const providedHash = sha256Hex(credential);
    if (!timingSafeEqualHex(device.credentialHash, providedHash)) {
      return next(new AppError('Invalid device credential', 403, 'AGENT_INVALID_CREDENTIAL'));
    }

    // Optional request-level HMAC + replay protection when headers are sent
    const timestamp = req.headers['x-nexus-timestamp'];
    const nonce = req.headers['x-nexus-nonce'];
    const signature = req.headers['x-nexus-signature'];

    if (timestamp || nonce || signature) {
      if (!timestamp || !nonce || !signature) {
        return next(new AppError('Incomplete request signature headers', 401, 'AGENT_BAD_SIGNATURE'));
      }
      const tsMs = Number(timestamp);
      if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > MAX_CLOCK_SKEW_MS) {
        return next(new AppError('Request timestamp outside allowed window', 401, 'AGENT_STALE_REQUEST'));
      }
      if ((device.lastSeenNonces || []).includes(String(nonce))) {
        return next(new AppError('Replayed agent request nonce rejected', 409, 'AGENT_REPLAY'));
      }
      const hmacSecret = decryptSecret(
        device.hmacSecretEncrypted,
        env.deviceSecretEncryptionKeyHex,
        'DEVICE_SECRET_ENCRYPTION_KEY'
      );
      const expectedSig = signAgentRequest(
        {
          method: req.method,
          path: req.originalUrl.split('?')[0],
          timestamp: String(timestamp),
          nonce: String(nonce),
          bodyString: req.rawBody || '',
        },
        hmacSecret
      );
      if (!timingSafeEqualHex(expectedSig, String(signature))) {
        return next(new AppError('Invalid agent request signature', 403, 'AGENT_BAD_SIGNATURE'));
      }
      const nextNonces = [...(device.lastSeenNonces || []), String(nonce)].slice(-NONCE_CACHE_SIZE);
      device.lastSeenNonces = nextNonces;
      await device.save();
    }

    req.device = device;

    const forwardedFor = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'];
    const remoteIp = String(
      (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor)?.split(',')[0]?.trim() ||
        req.ip ||
        req.socket?.remoteAddress ||
        ''
    ).slice(0, 100);
    const forwardedProto = req.headers['x-forwarded-proto'];
    const protocol = String(
      (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)?.split(',')[0]?.trim() ||
        req.protocol ||
        'http'
    ).toUpperCase();

    Device.updateOne(
      { _id: device._id },
      {
        $push: {
          recentRequests: {
            $each: [
              {
                timestamp: new Date(),
                protocol,
                method: req.method,
                path: req.originalUrl.split('?')[0],
                remoteIp,
              },
            ],
            $slice: -20,
          },
        },
      }
    ).catch(() => {});

    return next();
  } catch (err) {
    return next(err);
  }
}
