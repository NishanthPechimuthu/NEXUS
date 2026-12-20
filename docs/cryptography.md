# NEXUS Cryptography & Post-Quantum Readiness (ML-KEM)

## Interpretation of "MK-KIM"

NEXUS interprets "MK-KIM" as **ML-KEM (Module-Lattice-Based Key-Encapsulation Mechanism, NIST FIPS 203)** — specifically targeting **ML-KEM-768** in a hybrid key exchange (`X25519MLKEM768`) alongside classical TLS 1.3.

No custom lattice mathematics or custom cryptographic primitives are implemented anywhere in NEXUS.

## Verified Runtime Capability Snapshot (2026-12-20)

| Component | Observed Value | Status |
|---|---|---|
| Node.js runtime | `v22.22.1` | Verified locally |
| Bundled OpenSSL (Node) | `3.5.5` | Verified locally |
| Node JS `crypto.encapsulate` / `decapsulate` | `undefined` (not exposed in Node 22.22.1) | Not available in JS API |
| System OpenSSL (`openssl list -kem-algorithms`) | `ML-KEM-512`, `ML-KEM-768`, `ML-KEM-1024`, `X25519MLKEM768`, `SecP256r1MLKEM768`, `X448MLKEM1024`, `SecP384r1MLKEM1024` | Present in OpenSSL 3.5.5 library |
| End-to-end hybrid TLS 1.3 on Render edge | **Not tested** (no live Render deployment in build environment) | **NOT ACTIVE / NOT VERIFIED** |

## Current Status Classification

### Implemented
- **Transport:** TLS 1.3 / TLS 1.2+ with authenticated encryption (AEAD) and strict server certificate validation (`rejectUnauthorized: true`).
- **At-rest secret encryption:** AES-256-GCM (`v1:<iv>:<tag>:<ciphertext>`) for TOTP secrets (`TOTP_ENCRYPTION_KEY`) and per-device HMAC signing secrets (`DEVICE_SECRET_ENCRYPTION_KEY`).
- **Password & token hashing:** `bcryptjs` (cost 12) for passwords; SHA-256 for high-entropy random tokens (pairing tokens, refresh tokens, device credentials, recovery codes).
- **Command integrity:** HMAC-SHA256 over canonical JSON payload with timing-safe verification, expiry, and replay cache.
- **Provider interface & honest status reporting:** `master/server/src/crypto/pqProvider.js` probes the actual runtime and reports `pqHybridActive: false` until verified end-to-end. Exposed in `/api/health`, `/api/overview`, and **Settings → Cryptography**.

### Experimentally Available on Host OpenSSL (Not Yet Wired End-to-End)
- System OpenSSL 3.5.5 includes `ML-KEM-768` and hybrid `X25519MLKEM768`.

### Not Yet Supported / Not Claimed Active
- End-to-end `X25519MLKEM768` negotiation between the NEXUS Agent and Render's managed TLS edge terminator.
- Native Node.js `crypto.encapsulate` / `crypto.decapsulate` APIs (awaiting Node 24+ / deployment upgrade).
- Setting `PQ_MODE=hybrid-ml-kem-768-required` intentionally fails server startup until end-to-end hybrid negotiation is verified and enabled.

## Key Lifecycle & Threat Model

- Keys (`TOTP_ENCRYPTION_KEY`, `DEVICE_SECRET_ENCRYPTION_KEY`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`) are stored strictly in environment secrets (Render / untracked `.env`).
- Device credentials and HMAC secrets rotate per device through the console (**Rotate Credential** with TOTP step-up).
- Threat addressed by future hybrid PQ TLS: "harvest now, decrypt later" against classical ECDHE traffic. Until verified end-to-end, NEXUS explicitly labels its transport as classical **TLS 1.3**, not quantum-safe.
