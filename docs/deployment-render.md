# Deploying NEXUS Master on Render

## Blueprint

The repository includes [render.yaml](file:///home/nishanth/Project/NEXUS/render.yaml) defining:

1. `nexus-master-api` — Node.js Web Service (`plan: starter` recommended so instances do not sleep and drop Agent WebSockets).
2. `nexus-master-console` — Static Site publishing `master/client/dist` with SPA fallback rewrite to `/index.html`.

## Required Environment Secrets

Set all `sync: false` secrets in the Render dashboard for `nexus-master-api`:

- `APP_ORIGIN` — Deployed frontend URL (e.g., `https://nexus-master-console.onrender.com`)
- `CORS_ALLOWED_ORIGINS` — Exact frontend origin(s), comma-separated
- `MONGODB_URI` — MongoDB Atlas SRV URI using a least-privilege database user
- `JWT_ACCESS_SECRET` — 64+ random hex chars
- `JWT_REFRESH_SECRET` — 64+ random hex chars
- `TOTP_ENCRYPTION_KEY` — 64 hex chars (32 bytes)
- `DEVICE_SECRET_ENCRYPTION_KEY` — 64 hex chars (32 bytes)
- `SMTP_USER` — Gmail address with 2-Step Verification enabled
- `SMTP_APP_PASSWORD` — Google App Password (never normal Gmail password)
- `SMTP_FROM` — Verified sender address

For `nexus-master-console`:
- `VITE_API_BASE_URL` — Public URL of `nexus-master-api`
- `VITE_WS_BASE_URL` — Public `wss://` URL of `nexus-master-api`

## Health Check & Rollback

- Health endpoint: `GET /api/health` (checks MongoDB connection state, connected Agents, and cryptography status).
- Rollback: Use Render dashboard **Events → Rollback** to a prior healthy deploy. Agents reconnect automatically with exponential backoff and jitter.

## Limitations to Note

- In-memory rate limiting (`src/middleware/rateLimit.js`) applies per instance; horizontal scaling requires a shared store (e.g., Redis).
- MongoDB Atlas Network Access must permit Render's outbound egress IPs (or deliberate CIDR allowlist).
- Always test WebSocket persistence (`/ws/agent`) against the live Render plan after deployment.
