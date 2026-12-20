import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  encryptSecret,
  decryptSecret,
  generateOpaqueToken,
  sha256Hex,
  signCommand,
  verifyCommandSignature,
  generateRecoveryCodes,
  normalizeRecoveryCode,
  signAgentRequest,
} from '../src/crypto/secrets.js';
import { computeDeviceConnectivity } from '../src/services/deviceState.js';
import { isValidServiceName } from '../src/services/commandService.js';
import { probeCryptoCapabilities } from '../src/crypto/pqProvider.js';
import { logger } from '../src/services/logger.js';

const KEY_HEX = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('Master server cryptography & security helpers', () => {
  it('encrypts and decrypts secrets with AES-256-GCM', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const encrypted = encryptSecret(secret, KEY_HEX, 'TEST_KEY');
    assert.ok(encrypted.startsWith('v1:'));
    assert.notEqual(encrypted, secret);
    assert.equal(decryptSecret(encrypted, KEY_HEX, 'TEST_KEY'), secret);
  });

  it('rejects tampered AES-256-GCM ciphertext', () => {
    const encrypted = encryptSecret('sensitive-value', KEY_HEX, 'TEST_KEY');
    const parts = encrypted.split(':');
    parts[3] = `${parts[3].slice(0, -1)}${parts[3].endsWith('A') ? 'B' : 'A'}`;
    assert.throws(() => decryptSecret(parts.join(':'), KEY_HEX, 'TEST_KEY'));
  });

  it('generates high-entropy opaque tokens and SHA-256 hashes', () => {
    const t1 = generateOpaqueToken(32);
    const t2 = generateOpaqueToken(32);
    assert.notEqual(t1, t2);
    assert.ok(t1.length >= 40);
    assert.equal(sha256Hex(t1).length, 64);
  });

  it('signs and verifies commands and rejects tampering', () => {
    const cmd = {
      commandId: 'cmd_abc123',
      deviceId: 'dev_01',
      organizationId: 'org_01',
      serviceName: 'nginx',
      operation: 'restart',
      issuedAt: '2026-12-20T04:00:00.000Z',
      expiresAt: '2026-12-20T04:01:00.000Z',
    };
    const sig = signCommand(cmd, 'hmac-secret-value');
    assert.equal(verifyCommandSignature(cmd, sig, 'hmac-secret-value'), true);
    assert.equal(verifyCommandSignature({ ...cmd, operation: 'stop' }, sig, 'hmac-secret-value'), false);
    assert.equal(verifyCommandSignature(cmd, sig, 'wrong-secret'), false);
  });

  it('produces deterministic request HMAC signatures', () => {
    const a = signAgentRequest({ method: 'POST', path: '/api/agent/telemetry', timestamp: '1700000000000', nonce: 'n1', bodyString: '{"ok":true}' }, 'k1');
    const b = signAgentRequest({ method: 'POST', path: '/api/agent/telemetry', timestamp: '1700000000000', nonce: 'n1', bodyString: '{"ok":true}' }, 'k1');
    assert.equal(a, b);
    assert.equal(a.length, 64);
  });

  it('generates normalized single-use recovery codes', () => {
    const codes = generateRecoveryCodes(10);
    assert.equal(codes.length, 10);
    assert.equal(new Set(codes).size, 10);
    assert.match(codes[0], /^[0-9A-F]{5}-[0-9A-F]{5}$/);
    assert.equal(normalizeRecoveryCode(codes[0]).length, 10);
  });

  it('validates systemd service names against injection characters', () => {
    assert.equal(isValidServiceName('nginx'), true);
    assert.equal(isValidServiceName('redis-server'), true);
    assert.equal(isValidServiceName('postgresql@16-main'), true);
    assert.equal(isValidServiceName('nginx; rm -rf /'), false);
    assert.equal(isValidServiceName('../etc/passwd'), false);
    assert.equal(isValidServiceName('$(whoami)'), false);
    assert.equal(isValidServiceName(''), false);
  });

  it('redacts sensitive keys in structured logger', () => {
    const redacted = logger.redact({
      email: 'user@example.com',
      password: 'secret-password',
      totpSecret: 'BASE32SECRET',
      nested: { pairingToken: 'nxs_pair_abc', ok: true },
    });
    assert.equal(redacted.email, 'user@example.com');
    assert.equal(redacted.password, '[REDACTED]');
    assert.equal(redacted.totpSecret, '[REDACTED]');
    assert.equal(redacted.nested.pairingToken, '[REDACTED]');
    assert.equal(redacted.nested.ok, true);
  });

  it('probes PQ cryptography capabilities honestly', () => {
    const caps = probeCryptoCapabilities();
    assert.equal(caps.standard, 'NIST FIPS 203 (ML-KEM)');
    assert.equal(caps.targetProfile, 'ML-KEM-768');
    assert.equal(typeof caps.status.pqHybridActive, 'boolean');
    assert.equal(caps.status.pqHybridActive, false);
  });

  it('computes device connectivity and threshold status accurately', () => {
    const pending = computeDeviceConnectivity({ pairingState: 'pending' });
    assert.equal(pending.status, 'Pending');

    const offline = computeDeviceConnectivity(
      { pairingState: 'paired', lastHeartbeatAt: new Date(Date.now() - 180_000) },
      { heartbeatOfflineSeconds: 90, heartbeatStaleSeconds: 45 }
    );
    assert.equal(offline.connectivity, 'Offline');
    assert.equal(offline.status, 'Offline');

    const stale = computeDeviceConnectivity(
      { pairingState: 'paired', lastHeartbeatAt: new Date(Date.now() - 60_000), latestSummary: {} },
      { heartbeatOfflineSeconds: 90, heartbeatStaleSeconds: 45 }
    );
    assert.equal(stale.connectivity, 'Stale');
    assert.equal(stale.status, 'Warning');

    const crit = computeDeviceConnectivity(
      { pairingState: 'paired', lastHeartbeatAt: new Date(), latestSummary: { cpuPercent: 96 } },
      { cpuCriticalThreshold: 90 }
    );
    assert.equal(crit.status, 'Critical');

    const healthy = computeDeviceConnectivity({
      pairingState: 'paired',
      lastHeartbeatAt: new Date(),
      latestSummary: { cpuPercent: 24, memoryPercent: 40, diskPercent: 30 },
    });
    assert.equal(healthy.status, 'Online');
  });
});
