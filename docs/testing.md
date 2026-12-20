# NEXUS Testing Guide

Both `master/server` and `agent` use Node.js 22's built-in `node:test` runner and `node:assert/strict` (zero extra test-framework dependencies).

## Commands

```bash
# Run all automated unit/security tests
npm test

# Individual workspaces
npm run test:server
npm run test:agent

# Lint all three workspaces
npm run lint

# Build the React console
npm run build
```

## Test Coverage Included

- **Master Server (`master/server/tests/security.test.js`)**
  - AES-256-GCM encryption/decryption & tampered ciphertext rejection
  - High-entropy opaque tokens & SHA-256 hashing
  - HMAC-SHA256 command signing & tampering rejection
  - Deterministic Agent request signing
  - Recovery code generation & normalization
  - systemd service name validation against shell injection
  - Structured logger secret redaction
  - Honest PQ cryptography capability probe (`pqHybridActive === false`)
  - Device connectivity & threshold status calculation (`Online`, `Stale`/`Warning`, `Offline`, `Critical`, `Pending`)

- **Agent (`agent/tests/collectors.test.js`, `agent/tests/security.test.js`)**
  - CPU delta percentage calculation
  - `/proc/meminfo` parsing
  - `df` parsing & allowed-mount filtering
  - `/proc/net/dev` parsing & loopback exclusion
  - `systemctl show` parsing
  - Loopback-only Nginx URL enforcement (blocks SSRF)
  - Disabled collectors are neither collected nor transmitted
  - Valid signed command verification
  - Replay cache rejection
  - Wrong-device, expired, unapproved-service, disabled-control, and tampered-signature rejection
  - Fixed-argument `execFile` with `shell: false`
  - Bounded FIFO telemetry queue eviction

## What Requires Live Infrastructure (Manual / E2E)

- Full Express + MongoDB Atlas integration flow (signup → SMTP → TOTP → pairing → telemetry → signed command execution).
- WebSocket reconnect behavior against live Render deployment.
- Clean Ubuntu and Debian VM installation tests (`install.sh`, `upgrade.sh`, `uninstall.sh`, `polkit`).
