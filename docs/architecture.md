# NEXUS Architecture

NEXUS consists of two cooperating applications in a single monorepo:

1. **Master (`master/server` + `master/client`)** — Cloud-hosted control plane deployed on Render, backed by MongoDB Atlas and Gmail SMTP.
2. **Agent (`agent`)** — Lightweight Node.js daemon installed on monitored Ubuntu/Debian Linux VMs and managed by `systemd`.

## High-Level Data Flow

```mermaid
flowchart LR
    Admin[Administrator Browser] -->|HTTPS + HttpOnly Cookie + CSRF + TOTP| Client[React Console on Render]
    Client -->|REST API /api/*| Server[Express Master API on Render]
    Server -->|Mongoose TLS| Atlas[(MongoDB Atlas)]
    Server -->|STARTTLS 587| SMTP[Gmail SMTP]
    Agent[NEXUS Agent Daemon on Linux VM] -->|Outbound HTTPS + Device Bearer + HMAC| Server
    Agent <-->|Outbound WSS /ws/agent| Server
    Agent -->|execFile fixed args| Helper[nexus-service-helper + polkit]
```

## Key Design Decisions

- **No inbound VM ports or SSH required.** Agents initiate all outbound TLS connections (works behind NAT).
- **Least-privilege monorepo separation.** Neither the browser nor the Agent connects directly to MongoDB Atlas.
- **Dual command delivery path.** Commands push instantly over authenticated WebSocket when connected, with automatic HTTPS heartbeat-poll fallback before expiry.
- **Strict organization scoping.** Every tenant-owned MongoDB record carries `organizationId`, and every protected API verifies `Membership`.
- **Honest simulated demo isolation.** Demo workspaces are flagged `isDemo: true`, all seeded data carries `dataSource: 'SIMULATED'`, and real administrative commands are blocked on simulated devices.
