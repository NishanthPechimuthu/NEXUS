# NEXUS — Distributed Infrastructure Monitoring & Controlled Administration

NEXUS is a secure, centralized infrastructure monitoring and controlled administration platform built as an npm workspaces monorepo with two cooperating applications:

- **Master (`master/server` + `master/client`):** Cloud-hosted control plane (React + Vite web console and Node.js/Express API with authenticated WebSocket hub), designed for Render with MongoDB Atlas and Gmail SMTP.
- **Agent (`agent`):** Lightweight Node.js daemon installed on monitored Ubuntu/Debian Linux VMs and managed by `systemd`. Agents initiate outbound TLS connections to the Master—no inbound VM ports or SSH access are required.

> **Scope discipline:** Initial release targets Ubuntu and Debian Linux VMs only. Arbitrary shell execution, remote terminals, script uploads, and custom cryptographic primitives are excluded by design.

## Repository Structure

```text
NEXUS/
├── master/
│   ├── server/          # Express API, Mongoose models (14 schemas), TOTP/SMTP auth, WS hub
│   └── client/          # React 18 + Vite console following STYLE_GUIDE.md
├── agent/               # Node.js Linux VM daemon, collectors, queue, systemd/polkit packaging
├── docs/                # Architecture, security, cryptography, deployment, API & testing docs
├── render.yaml          # Render Blueprint (API Web Service + Console Static Site)
├── .env.example         # Placeholder environment variable reference
├── TRACK.md             # Live milestone & verification tracker
├── MASTER_PROMPT.md     # Governing engineering specification
├── BUILD_OBJECTIVES.md  # Functional specification & delivery order
├── STYLE_GUIDE.md       # Dark industrial UI design system
└── VERIFICATION.md      # Acceptance & security review checklist
```

## Core Capabilities

- **Authentication & Account Security:** Email/password signup, Gmail SMTP email verification (`STARTTLS`), mandatory RFC 6238 TOTP enrollment (AES-256-GCM encrypted at rest) with QR provisioning URI, step-replay prevention, 10 hashed single-use recovery codes, rotating refresh cookies with `HttpOnly`/`SameSite`, CSRF double-submit header, rate limiting, and `Owner` / `Admin` / `Operator` / `Viewer` RBAC.
- **Organization Isolation:** Every tenant-owned record is scoped by `organizationId`, and every protected API verifies membership.
- **One-Time Device Pairing:** CSPRNG pairing tokens stored solely as SHA-256 hashes with expiry and atomic single-use consumption. Paired Agents receive a separate long-term credential and per-device HMAC signing key, supporting rotation and immediate revocation.
- **Configurable Monitoring:** Per-device opt-in collectors for CPU, memory, disk, network/IP, uptime/load, loopback-only Nginx health checks, and explicitly approved `systemd` services. Disabled modules are neither collected nor transmitted.
- **Controlled Service Operations:** Fixed operations only (`status`, `start`, `stop`, `restart`) on approved `systemd` units. Requires explicit confirmation + fresh TOTP step-up, HMAC-SHA256 command signature, expiry, replay protection, and fixed-argument `execFile` (`shell: false`) through a narrowly scoped helper (`nexus-service-helper`) and optional `polkit` rule.
- **Auditability:** Append-only `AuditEvent` trail with recursive secret/OTP redaction across logs and audit metadata.
- **Demo / Preview Isolation:** Seedable demo workspace flagged `isDemo: true` with all records visibly tagged `SIMULATED`. Real administrative commands are blocked on simulated devices.

## Quick Start (Local Development)

### Prerequisites

- Node.js `>= 20.0.0` (verified locally on `v22.22.1`)
- npm `>= 9`
- MongoDB Atlas URI (or local MongoDB instance)
- Optional: Gmail account with 2-Step Verification and a Google App Password for live email delivery

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy [.env.example](file:///home/nishanth/Project/NEXUS/.env.example) into `master/server/.env` and replace all placeholders (never commit `.env` files):

```bash
cp master/server/.env.example master/server/.env
cp master/client/.env.example master/client/.env
```

Generate 32-byte hex keys locally:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Key server variables:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB Atlas SRV connection string (server-side only) |
| `APP_ORIGIN` / `CORS_ALLOWED_ORIGINS` | Allowed frontend origin(s) |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Session signing secrets |
| `TOTP_ENCRYPTION_KEY` | 64-hex-char AES-256-GCM key for TOTP secrets |
| `DEVICE_SECRET_ENCRYPTION_KEY` | 64-hex-char AES-256-GCM key for per-device HMAC keys |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Gmail SMTP (`smtp.gmail.com`, `587`, `false` for STARTTLS) |
| `SMTP_USER`, `SMTP_APP_PASSWORD`, `SMTP_FROM` | Gmail address + Google App Password + verified sender |
| `PQ_MODE` | `auto` \| `disabled` \| `hybrid-ml-kem-768-required` |
| `ALLOW_DEMO_SEED` | Must be explicitly `true` to run `npm run seed:demo` |

### 3. Run Locally

```bash
# Terminal 1 — Master API & WebSocket server (default http://localhost:4000)
npm run dev:server

# Terminal 2 — React control plane console (default http://localhost:5173)
npm run dev:client
```

### 4. Seed Simulated Demo Workspace (Optional)

```bash
ALLOW_DEMO_SEED=true MONGODB_URI="mongodb+srv://..." npm run seed:demo
```

All seeded environments, devices, metrics, services, and incidents are tagged `SIMULATED`.

### 5. Install & Pair the Agent on Ubuntu / Debian

See the full step-by-step guide in [docs/agent-installation.md](file:///home/nishanth/Project/NEXUS/docs/agent-installation.md).

```bash
cd agent
sudo bash packaging/install.sh
sudo nexus-agent-pair
sudo systemctl enable --now nexus-agent
sudo systemctl status nexus-agent
sudo journalctl -u nexus-agent -f
```

## Verification Commands

```bash
# Run all automated tests (Master server + Agent)
npm test

# Individual suites
npm run test:server
npm run test:agent

# Lint all workspaces (server, client, agent)
npm run lint

# Build the React console for production
npm run build
```

Latest verified results (recorded in [TRACK.md](file:///home/nishanth/Project/NEXUS/TRACK.md)):
- `npm --workspace master/server test`: **10 / 10 passed**
- `npm --workspace agent test`: **13 / 13 passed**
- `npm run lint`: **0 errors** (1 non-blocking `react-refresh/only-export-components` warning in `AuthContext.jsx`)
- `npm run build`: **passed** (`dist/assets/index-vEE7bLLJ.js`, 273.41 kB)
- `bash -n` on Agent shell scripts: **passed**
- `GET /api/health` smoke check: **HTTP 200** (`status: "degraded"` without `MONGODB_URI`, `pqHybridActive: false`)

## Cryptography & Post-Quantum Status (ML-KEM)

NEXUS interprets "MK-KIM" as NIST-standardized **ML-KEM (FIPS 203)** targeting **ML-KEM-768** hybrid key exchange (`X25519MLKEM768`).

- Active transport today: **TLS 1.3 (classical ECDHE + AEAD)**.
- Local system OpenSSL `3.5.5` lists `ML-KEM-768` and `X25519MLKEM768`, whereas Node.js `v22.22.1` does not yet expose `crypto.encapsulate` / `crypto.decapsulate`, and Render edge TLS negotiation has not been traced end-to-end.
- Therefore, hybrid PQ transport is isolated behind `master/server/src/crypto/pqProvider.js` and **honestly reported as not yet active / not verified end-to-end**. Details are documented in [docs/cryptography.md](file:///home/nishanth/Project/NEXUS/docs/cryptography.md).

## Documentation

- [Architecture](file:///home/nishanth/Project/NEXUS/docs/architecture.md)
- [Security Design](file:///home/nishanth/Project/NEXUS/docs/security.md)
- [Cryptography & ML-KEM](file:///home/nishanth/Project/NEXUS/docs/cryptography.md)
- [Render Deployment](file:///home/nishanth/Project/NEXUS/docs/deployment-render.md)
- [Agent Installation Guide (Ubuntu/Debian)](file:///home/nishanth/Project/NEXUS/docs/agent-installation.md)
- [API Reference](file:///home/nishanth/Project/NEXUS/docs/api.md)
- [Testing Guide](file:///home/nishanth/Project/NEXUS/docs/testing.md)
- [Known Limitations](file:///home/nishanth/Project/NEXUS/docs/limitations.md)
- [Implementation Tracker (`TRACK.md`)](file:///home/nishanth/Project/NEXUS/TRACK.md)

## Known Unverified External Dependencies

Do not treat this release as production-certified until the following live-environment checks listed in [docs/limitations.md](file:///home/nishanth/Project/NEXUS/docs/limitations.md) and [VERIFICATION.md](file:///home/nishanth/Project/NEXUS/VERIFICATION.md) are executed:

1. Live MongoDB Atlas connectivity, IP allowlist, and TTL index behavior.
2. Live Gmail SMTP verification delivery with a Google App Password.
3. Live Render deployment and external persistent WebSocket reconnect test on an always-on plan.
4. Clean Ubuntu and Debian VM execution of `install.sh`, `nexus-agent.service`, `polkit-nexus-agent.rules`, `upgrade.sh`, and `uninstall.sh`.
5. End-to-end negotiated `X25519MLKEM768` TLS 1.3 handshake trace.
6. Full HTTP + Mongoose integration tests against a running database and UI screenshots.
