import crypto from 'node:crypto';
import tls from 'node:tls';
import { execFileSync } from 'node:child_process';
import { env } from '../config/env.js';

/**
 * Post-Quantum Cryptography Provider Interface (ML-KEM / NIST FIPS 203).
 *
 * IMPORTANT:
 * - Does NOT implement custom lattice math or custom cryptographic primitives.
 * - Reports exact runtime capabilities honestly so the UI and docs never
 *   mislabel conventional TLS 1.3 connections as quantum-safe.
 */

let cachedCapabilities = null;

function probeOpenSslKemAlgorithms() {
  try {
    const out = execFileSync('openssl', ['list', '-kem-algorithms'], {
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const lines = out
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const hasMlKem768 = lines.some((l) => /ML-KEM-768|MLKEM768/i.test(l));
    const hasHybridX25519 = lines.some((l) => /X25519MLKEM768/i.test(l));
    const hasHybridP256 = lines.some((l) => /SecP256r1MLKEM768/i.test(l));
    return { available: true, hasMlKem768, hasHybridX25519, hasHybridP256 };
  } catch {
    return {
      available: false,
      hasMlKem768: false,
      hasHybridX25519: false,
      hasHybridP256: false,
    };
  }
}

export function probeCryptoCapabilities() {
  if (cachedCapabilities) return cachedCapabilities;

  const nodeVersion = process.version;
  const bundledOpenSsl = process.versions.openssl || 'unknown';
  const nodeHasNativeKem =
    typeof crypto.encapsulate === 'function' && typeof crypto.decapsulate === 'function';
  const systemOpenSsl = probeOpenSslKemAlgorithms();
  const defaultEcdhCurve = tls.DEFAULT_ECDH_CURVE || 'auto';
  const supportsTls13 = typeof tls.DEFAULT_MAX_VERSION === 'string' && tls.DEFAULT_MAX_VERSION === 'TLSv1.3';

  const hybridEndToEndVerified = false;
  const activeTransport = supportsTls13 ? 'TLS 1.3 (classical ECDHE + AEAD)' : 'TLS 1.2+';

  cachedCapabilities = {
    standard: 'NIST FIPS 203 (ML-KEM)',
    targetProfile: 'ML-KEM-768',
    preferredHybridGroup: 'X25519MLKEM768',
    configuredMode: env.PQ_MODE,
    runtime: {
      nodeVersion,
      bundledOpenSsl,
      nodeHasNativeKem,
      defaultEcdhCurve,
      supportsTls13,
      systemOpenSslKemProbe: systemOpenSsl,
    },
    status: {
      activeTransport,
      pqHybridActive: hybridEndToEndVerified,
      label: hybridEndToEndVerified
        ? 'Hybrid PQ Active (X25519MLKEM768)'
        : 'TLS 1.3 Active — Hybrid ML-KEM-768 Not Verified End-to-End',
      reason: nodeHasNativeKem
        ? 'Node exposes KEM APIs, awaiting verified end-to-end Render/Agent hybrid TLS handshake trace.'
        : 'Node.js runtime does not expose crypto.encapsulate/decapsulate yet, and Render edge TLS group negotiation has not been verified end-to-end.',
    },
    checkedAt: new Date().toISOString(),
  };

  return cachedCapabilities;
}

export function getCryptoStatusForApi() {
  return probeCryptoCapabilities();
}

export function assertPqPolicySatisfied() {
  const caps = probeCryptoCapabilities();
  if (env.PQ_MODE === 'hybrid-ml-kem-768-required' && !caps.status.pqHybridActive) {
    throw new Error(
      'PQ_MODE=hybrid-ml-kem-768-required cannot be satisfied: end-to-end hybrid ML-KEM-768 is not active on this runtime.'
    );
  }
  return caps;
}
