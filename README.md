# NEXUS — Distributed Infrastructure Monitoring & Controlled Administration

**NEXUS** is a secure, centralized infrastructure monitoring and controlled administration platform for Linux VMs (Ubuntu and Debian). It separates responsibilities between a cloud-hosted **Master** control plane and an unprivileged **Agent** daemon installed on each monitored VM.

Agents initiate all connections outbound over TLS/WSS to the Master—requiring **no inbound VM ports** and **no SSH access**.

> **Scope discipline:** Initial release targets Ubuntu and Debian Linux VMs. Arbitrary shell execution, remote terminals, script uploads, and custom cryptographic primitives are excluded by design.

---

## Table of Contents

1. [Features and Functionality](#features-and-functionality)
2. [Technologies Used](#technologies-used)
3. [Application Architecture](#application-architecture)
4. [Setup and Installation Instructions](#setup-and-installation-instructions)
5. [Instructions to Run the Application](#instructions-to-run-the-application)
6. [Screenshots & Demonstration](#screenshots--demonstration)
7. [AI Development Experience (Code0)](#ai-development-experience-code0)
8. [Verification & Known Limitations](#verification--known-limitations)

---

## Features and Functionality

- **Account Security & Mandatory MFA:**
  - Email/password registration with `bcryptjs` (cost 12) password hashing.
  - Gmail SMTP (`STARTTLS`) email verification with a styled HTML email link (`/verify-email?token=...`).
  - Mandatory RFC 6238 TOTP authenticator enrollment (QR code + provisioning URI) before an account can become active; TOTP secrets are encrypted at rest with AES-256-GCM.
  - Step-replay prevention (`lastTotpStep`), rate limiting, account lockout, and 10 SHA-256-hashed single-use recovery codes.
  - Short-lived `HttpOnly` JWT access cookies, rotating opaque refresh tokens, double-submit `X-CSRF-Token` protection, and active session revocation.
- **Multi-Tenant Organizations & RBAC:**
  - Strict `organizationId` scoping across all data models and APIs.
  - Four roles: `Owner`, `Admin`, `Operator`, and `Viewer`.
  - Lifecycle environments (`Development`, `Testing`, `Staging`, `Production`, `Sandbox`, `Custom`) with search, filter, sort, and pagination.
- **Secure Device Onboarding & Lifecycle:**
  - High-entropy one-time pairing tokens (`nxs_pair_...`) stored solely as SHA-256 hashes with TTL expiry and atomic single-use consumption.
  - Separate long-term `deviceCredential` (`nxs_dev_...`) and per-device `hmacSecret` stored on the VM with `0600` permissions.
  - Credential rotation, immediate device revocation, and full device deletion (with TOTP step-up).
- **Opt-In VM Telemetry & Service Monitoring:**
  - Per-device `MonitoringConfiguration` for CPU, memory, disk mounts, network interfaces/IPs, uptime/load, loopback-only Nginx health checks (`127.0.0.1` / `localhost`), and explicitly approved `systemd` units.
  - Disabled collectors are neither collected nor transmitted.
  - Bounded FIFO retry queue (`queue.json`, max 120 items / 2 MB) with exponential backoff + jitter for offline resilience.
  - Tracks incoming Agent request source IP, protocol (`HTTPS` / `WSS` / `WS`), method, and endpoint on each device.
- **Controlled Remote Administration:**
  - Fixed operations only (`status`, `start`, `stop`, `restart`) on explicitly approved `systemd` units.
  - Requires UI target confirmation, fresh TOTP step-up, HMAC-SHA256 command signature, short expiry, replay-cache validation, and `execFile` (`shell: false`) through a narrowly scoped helper (`/usr/local/libexec/nexus-service-helper`) and `polkit` rule.
- **Auditability & Demo Mode:**
  - Append-only `AuditEvent` trail with recursive secret/OTP redaction.
  - Seedable demo workspace (`isDemo: true`) where all records are visibly tagged `SIMULATED` and real administrative commands are blocked.

---

## Technologies Used

| Layer | Technologies |
|---|---|
| **Frontend (`master/client`)** | React 18, React Router v7, Vite 6, Lucide Icons, Custom CSS Design Tokens (`Inter` + `JetBrains Mono`) |
| **Backend (`master/server`)** | Node.js 22 (ESM), Express.js, WebSocket (`ws`), Mongoose, Zod, `bcryptjs`, `jsonwebtoken`, `otpauth`, `qrcode`, `helmet`, `cors`, `cookie-parser` |
| **Database** | MongoDB Atlas (with TTL indexes & tenant-scoped schemas) |
| **Email** | Nodemailer + Gmail SMTP (`STARTTLS` on port `587` with Google App Password) |
| **Agent (`agent`)** | Node.js 22 (ESM), `ws`, Linux `/proc` & `df` & `systemctl` collectors, `systemd` + `journald` + `polkit` |
| **Testing & Linting** | Node built-in test runner (`node:test` + `node:assert/strict`), ESLint 9 |
| **Deployment** | Render (`render.yaml` Web Service + Static Site), Ubuntu 22.04/24.04 & Debian 12+ |

---

## Application Architecture

```text
┌───────────────────────────┐       HTTPS + Cookies + CSRF + TOTP       ┌─────────────────────────────┐
│   Administrator Browser   │ ────────────────────────────────────────▶ │  NEXUS Console (React/Vite) │
└───────────────────────────┘                                           └──────────────┬──────────────┘
                                                                                       │ /api/*
                                                                                       ▼
┌───────────────────────────┐       Mongoose TLS (Server-Side Only)     ┌─────────────────────────────┐
│      MongoDB Atlas        │ ◀──────────────────────────────────────── │   NEXUS Master API & WS     │
└───────────────────────────┘                                           │  (Express + ws + Nodemailer)│
                                                                        └──────┬───────────────▲──────┘
┌───────────────────────────┐       STARTTLS (587)                             │               │
│        Gmail SMTP         │ ◀────────────────────────────────────────────────┘               │
└───────────────────────────┘                                                                  │
                                                          Outbound HTTPS (Bearer + HMAC-SHA256)│
                                                          & Outbound WSS (/ws/agent)           │
                                                                                               │
                                                                        ┌──────────────────────┴──────┐
                                                                        │    NEXUS Agent Daemon       │
                                                                        │ (systemd user: nexus-agent) │
                                                                        └──────────────┬──────────────┘
                                                                                       │ execFile (shell: false)
                                                                                       ▼
                                                                        ┌─────────────────────────────┐
                                                                        │ nexus-service-helper +      │
                                                                        │ polkit (approved units only)│
                                                                        └─────────────────────────────┘
```

### Repository Layout

```text
NEXUS/
├── master/
│   ├── server/          # Express API, 14 Mongoose models, TOTP/SMTP auth, WS hub, demo seed
│   └── client/          # React 18 + Vite web console
├── agent/               # Linux VM daemon, collectors, bounded queue, systemd/polkit packaging
├── docs/                # Architecture, security, cryptography, Render, Agent install, API & testing docs
├── render.yaml          # Render Blueprint (API Web Service + Console Static Site)
├── .env.example         # Placeholder environment variable reference
└── package.json         # npm workspaces root
```

---

## Setup and Installation Instructions

### Part A — Master Application (`master/server` & `master/client`)

#### Prerequisites
- Node.js `>= 20.0.0` (verified on `v22.22.1`) and npm `>= 9`
- A MongoDB Atlas cluster URI with a least-privilege database user
- A Gmail account with 2-Step Verification enabled and a **Google App Password**

#### 1. Clone and Install Dependencies
```bash
git clone <your-repo-url> NEXUS
cd NEXUS
npm install
```

#### 2. Configure Environment Variables
Copy the placeholder templates into untracked `.env` files:
```bash
cp master/server/.env.example master/server/.env
cp master/client/.env.example master/client/.env
```

Generate random 32-byte hex keys for `TOTP_ENCRYPTION_KEY`, `DEVICE_SECRET_ENCRYPTION_KEY`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET`:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Edit `master/server/.env` with your values:
```env
NODE_ENV=development
PORT=4000
APP_ORIGIN=http://localhost:5173
CORS_ALLOWED_ORIGINS=http://localhost:5173

MONGODB_URI=mongodb+srv://<db_user>:<db_password>@<cluster-host>/nexus?retryWrites=true&w=majority

JWT_ACCESS_SECRET=<64-hex-char-random-secret>
JWT_REFRESH_SECRET=<64-hex-char-random-secret>
TOTP_ENCRYPTION_KEY=<64-hex-char-random-32-byte-hex-key>
DEVICE_SECRET_ENCRYPTION_KEY=<64-hex-char-random-32-byte-hex-key>

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<your-gmail-address@gmail.com>
SMTP_APP_PASSWORD=<16-char-google-app-password>
SMTP_FROM=<verified-sender@gmail.com>

PQ_MODE=auto
ALLOW_DEMO_SEED=true
```
> **Render Deployment:** Use [render.yaml](./render.yaml) to deploy `nexus-master-api` (Web Service, always-on `starter` plan) and `nexus-master-console` (Static Site), setting all secrets in the Render dashboard. See [docs/deployment-render.md](./docs/deployment-render.md).

---

### Part B — Agent System on Linux Servers (`Ubuntu 22.04/24.04` or `Debian 12+`)

#### Prerequisites on the Target VM
- Node.js `>= 20.0.0`
- `systemd` (`systemctl` & `journald`)
- Outbound HTTPS/WSS (`443`) access to your Master URL (no inbound ports needed)

#### 1. Install the Agent Package
Copy the `agent/` directory to the Linux server, then run the interactive installer:
```bash
cd agent
sudo bash packaging/install.sh
```
The installer creates the dedicated unprivileged user `nexus-agent`, installs files to `/opt/nexus-agent`, sets restrictive permissions on `/etc/nexus-agent` (`0750`) and `/var/lib/nexus-agent` (`0750`), and installs `nexus-agent.service`, `nexus-service-helper`, and `nexus-agent-pair`.

#### 2. Pair the VM with NEXUS Master
1. In the NEXUS Master console, open **Devices → Add Device**, select an environment, and copy the one-time pairing token.
2. On the Linux VM, run the hidden-input pairing CLI (secrets are never passed in CLI arguments):
   ```bash
   sudo nexus-agent-pair
   ```
   Enter your Master `https://...` URL and paste the one-time pairing token. Credentials are saved to `/etc/nexus-agent/credentials.json` with mode `0600`.

#### 3. (Optional) Configure Local Nginx Probe & Approved `systemd` Control
- **Loopback Nginx Health:** Add a loopback-only server block (e.g., `127.0.0.1:8080/nginx-health`) and set it in **Device → Configuration**.
- **Approved `systemd` Control (`start`/`stop`/`restart`):**
  1. List approved unit names (one per line, without `.service`) in `/etc/nexus-agent/allowed-services` (`root:nexus-agent 0640`).
  2. Install `/etc/polkit-1/rules.d/50-nexus-agent.rules` from [polkit-nexus-agent.rules](./agent/packaging/polkit-nexus-agent.rules) naming those exact units, then `sudo systemctl restart polkit`.
  3. Enable **Allow start / stop / restart operations** in **Device → Configuration**.

Full details, upgrade, uninstall, and troubleshooting steps are in [docs/agent-installation.md](./docs/agent-installation.md).

---

## Instructions to Run the Application

### 1. Run Master Application (Local Development)
```bash
# Terminal 1 — Start Master API & WebSocket server (port 4000)
npm run dev:server

# Terminal 2 — Start React control plane console (port 5173)
npm run dev:client
```
Open `http://localhost:5173`, sign up at `/signup`, scan the TOTP QR code, save your recovery codes, click the verification link sent via Gmail SMTP, and sign in at `/login`.

*(Optional)* Seed the `SIMULATED` demo workspace:
```bash
npm run seed:demo
```

### 2. Run Master Application (Production Build)
```bash
npm run build          # Builds master/client/dist
npm run start:server   # Starts master/server on PORT
```

### 3. Run Agent System on Linux Servers
```bash
# Enable and start the systemd service
sudo systemctl enable --now nexus-agent

# Check service status
sudo systemctl status nexus-agent

# Follow live structured logs in journald
sudo journalctl -u nexus-agent -f

# Run authenticated health check against Master
sudo -u nexus-agent env \
  NEXUS_CONFIG_PATH=/etc/nexus-agent/config.json \
  NEXUS_CREDENTIALS_PATH=/etc/nexus-agent/credentials.json \
  node /opt/nexus-agent/src/index.js --health
```

### 4. Run Automated Tests & Linting
```bash
npm test    # Master server tests (10/10) + Agent tests (13/13)
npm run lint
```

---

## Screenshots & Demonstration

A live end-to-end walkthrough can be explored either with real paired Ubuntu/Debian VMs or via the isolated `SIMULATED` demo workspace (`npm run seed:demo`):

1. **Signup & Mandatory TOTP Enrollment (`/signup`)** — Account creation, QR provisioning, and single-use recovery code generation.
![Login](img/login.png)
2. **Fleet Overview (`/`) & Devices (`/devices`)** — Real-time `Online` / `Warning (Stale)` / `Offline` / `Critical` health badges, environment breakdown, and one-time pairing modal.
![Home](img/dashboard.png)
![Add Device](img/add_new_device.png)
![Device Id](img/device_pair.png)
![Clone Agent](img/install_agent_vm.png)
![Install agent to vm](img/install_agent.png)
![System pairing](img/system_pairing.png)
3. **Device Detail (`/devices/:deviceId`)** — Live CPU, memory, disk, load, loopback Nginx health, recent Agent request IP/protocol table (`HTTPS` / `WSS`), approved `systemd` service states, and TOTP step-up command execution.
![dashboard](img/dashboard-1.png)
![VM Metrics](img/vm-metrics.png)

4. **Audit Logs (`/audit`)** — Append-only trail of logins, pairing, config changes, and command results.
![request log](img/reuest_log.png)
![Settings](img/settings.png)

---

## AI Development Experience (Code0)

We used **Code0** as an architectural and implementation assistant throughout the project, breaking work into verifiable milestones and validating every security boundary with tests and live VM runs:

1. **Cryptography & Post-Quantum Readiness (ML-KEM / "ML-KIM"):**
   - Interpreted "ML-KIM" as NIST FIPS 203 **ML-KEM (ML-KEM-768)** hybrid key exchange (`X25519MLKEM768`) rather than inventing custom lattice math.
   - Built `master/server/src/crypto/pqProvider.js` to probe actual runtime capabilities (`Node v22.22.1`, bundled OpenSSL `3.5.5`, system OpenSSL `ML-KEM-768` algorithms) and honestly report `pqHybridActive: false` until verified end-to-end on the deployed TLS stack—keeping standard **TLS 1.3 + AEAD** active for transport and **AES-256-GCM** for at-rest TOTP and HMAC secrets. See [docs/cryptography.md](./docs/cryptography.md).

2. **Building the Linux Agent System (`agent`):**
   - Designed and implemented modular, independently testable collectors for CPU, memory, disk, network/IP, uptime/load, loopback-only Nginx health, and approved `systemd` unit states, honoring Master-side enable/disable flags.
   - Added a bounded FIFO telemetry queue, exponential backoff with jitter, authenticated WebSocket + HTTPS poll fallback, replay-checked HMAC-SHA256 command verification, fixed-argument `execFile` (`shell: false`), and Ubuntu/Debian `systemd` + `polkit` packaging.

3. **Updating and Refining the Web Console UI (`master/client`):**
   - Implemented the dark industrial control-room UI (`STYLE_GUIDE.md`) with reusable components (`StatusBadge`, `MetricCard`, `DataTable`, `SparkChart`, `ConfirmDialog`, `TOTPChallenge`, `SimulatedBanner`), separate `/login`, `/signup`, and `/verify-email` link-only routes, `NEXUS.ico` favicon, Device Deletion with TOTP step-up, auto-polling on device views, and a **Recent Agent Requests (IP & Protocol)** table.

4. **Debugging & Fixing Real-World Issues:**
   - **Gmail SMTP & Styled Email:** Configured Nodemailer `STARTTLS` with safe retry handling and a dark-themed, high-contrast HTML verification email template (`sendVerificationEmail` in `master/server/src/services/email.js`) plus `GET /api/auth/verify-email` for one-click link verification.
   - **TOTP Validation & Replay Protection:** Fixed TOTP verification (`verifyTotpToken` in `master/server/src/crypto/totp.js`) with `lastTotpStep` tracking to reject replayed 30-second codes, attempt throttling/lockout, and fresh TOTP step-up enforcement on privileged actions.
   - **CORS, Pairing Permissions & `systemd` Hardening:** Fixed `CORS_ALLOWED_ORIGINS` for tunnel/dev origins, resolved `EACCES` during `sudo nexus-agent-pair` by running the wrapper as `root` with pre-flight directory checks and `chown` to `nexus-agent`, added `AF_NETLINK` to `RestrictAddressFamilies` in `nexus-agent.service` so `os.networkInterfaces()` works without `EAFNOSUPPORT (97)`, and documented `polkit` rules for unprivileged `systemd` unit control.

---

## Verification & Known Limitations

- **Verified locally:** `npm test` (10 server + 13 agent tests), `npm run lint` (0 errors), `npm run build`, `bash -n` on packaging scripts, and live Ubuntu VM pairing, telemetry, Nginx probe, `systemd` monitoring, and request IP/protocol tracking.
- **Documentation:** [Architecture](./docs/architecture.md) · [Security](./docs/security.md) · [Cryptography](./docs/cryptography.md) · [Render Deployment](./docs/deployment-render.md) · [Agent Installation](./docs/agent-installation.md) · [API Reference](./docs/api.md) · [Testing](./docs/testing.md) · [Known Limitations](./docs/limitations.md)
