# NEXUS Security Design

## Authentication & Account Security

- **Password hashing:** `bcryptjs` (cost 12).
- **Email verification:** High-entropy token hashed with SHA-256 and stored in MongoDB with expiry; sent via Gmail SMTP (`STARTTLS` with certificate validation).
- **Mandatory TOTP enrollment:** RFC 6238 (`otpauth`) secret encrypted at rest with AES-256-GCM using `TOTP_ENCRYPTION_KEY` held outside MongoDB. Accounts stay `pending_email` / `pending_totp` until **both** email verification and first TOTP code verification succeed.
- **Replay prevention:** `lastTotpStep` tracked per user so a 30-second OTP cannot be replayed.
- **Recovery codes:** 10 single-use codes stored solely as SHA-256 hashes.
- **Sessions & CSRF:** Short-lived JWT access token (`HttpOnly`, `SameSite`, `Secure` in production) plus rotating opaque refresh token hashed in MongoDB `Session`. Cookie-authenticated mutating routes require double-submit `X-CSRF-Token`.
- **Rate limiting & lockouts:** Sliding-window limiters on auth, OTP, pairing, and general API endpoints, plus account lockout after repeated failures.

## Device Identity & Pairing

- One-time pairing tokens carry 32 bytes of CSPRNG entropy (`base64url`), stored only as SHA-256 hashes with expiry and atomic single-use consumption.
- After pairing, the Agent receives a separate long-term `deviceCredential` and per-device `hmacSecret` stored with mode `0600`.
- Device revocation immediately clears server-side credential hashes/secrets and closes active WebSocket connections.
- Credential rotation invalidates the prior credential and issues a fresh one-time re-pairing token.

## Controlled Remote Administration

- Fixed operations only: `status`, `start`, `stop`, `restart`.
- No shell execution, remote terminal, script upload, or arbitrary unit names.
- Service names validated on both Master and Agent against strict allowlist regex and per-device `approvedServices`.
- Fresh TOTP step-up required for service commands, credential rotation, device revocation, and role updates.
- Commands carry unique `commandId`, `issuedAt`, `expiresAt`, target `deviceId`, `organizationId`, and HMAC-SHA256 `signature`.
- Agent validates signature (timing-safe), target, organization, expiry, replay cache, and local allowlist, then executes via `execFile` with `shell: false`.
- Mutating operations invoke `/usr/local/libexec/nexus-service-helper` using an explicit local allowlist file and optional `polkit` rule so the Agent itself runs unprivileged.

## Auditability

- `AuditEvent` records are append-only from normal application workflows (Mongoose pre-hooks block `updateOne`, `updateMany`, `findOneAndUpdate`, `deleteOne`, `deleteMany`).
- Structured logger and audit helper recursively redact sensitive keys (`password`, `totpSecret`, `pairingToken`, `deviceCredential`, `hmacSecret`, `recoveryCodes`, `authorization`, etc.).
