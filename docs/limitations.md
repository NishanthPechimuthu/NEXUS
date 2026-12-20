# NEXUS Known Limitations & Unverified Items

Honest accounting of items not yet verified end-to-end as of `2026-12-20`:

1. **Live MongoDB Atlas connectivity:** Not tested against an Atlas cluster from this build environment (no Atlas credentials or outbound database connection). TTL indexes, Atlas IP access list, and query performance under load require live testing.
2. **Live Gmail SMTP delivery:** Nodemailer STARTTLS integration is implemented, but real delivery using a Google App Password has not been executed yet.
3. **Render live deployment & WebSocket persistence:** `render.yaml` and `/api/health` are configured, but live Render deployment, CORS origin pairing, and long-lived external Agent WebSocket connections must be tested on an always-on Render plan.
4. **Clean Ubuntu & Debian VM installation:** `agent/packaging/` (`install.sh`, `upgrade.sh`, `uninstall.sh`, `nexus-agent.service`, `nexus-service-helper`, `polkit-nexus-agent.rules`) has not yet been executed on clean VMs.
5. **Post-quantum hybrid ML-KEM-768 transport:** System OpenSSL 3.5.5 includes `ML-KEM-768` and `X25519MLKEM768`, but Node.js `v22.22.1` does not expose `crypto.encapsulate` / `crypto.decapsulate`, and Render edge TLS negotiation has not been traced end-to-end. Transport is honestly reported as classical **TLS 1.3**, not quantum-safe.
6. **Single-instance in-memory rate limiting & WS registry:** `rateLimit.js` and `wsHub.js` keep state in memory; multi-instance horizontal scaling on Render will require Redis or equivalent shared coordination.
7. **HTTP+Mongoose full integration test suite:** Server unit/security tests run with `node:test`, but full end-to-end route tests against a running MongoDB instance (`mongodb-memory-server` or Atlas test DB) are not yet executed.
8. **Screenshots:** UI evidence screenshots for signup/TOTP, pairing modal, telemetry charts, and audit logs must be captured after running against a live backend.
