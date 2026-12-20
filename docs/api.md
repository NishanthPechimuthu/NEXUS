# NEXUS Master API Reference

All browser-facing mutating endpoints require a valid session cookie and `X-CSRF-Token` header. Privileged actions require a fresh 6-digit RFC 6238 code in `X-TOTP-Code`.

## Health
- `GET /api/health` — Public health check (DB state, connected Agents, PQ crypto status).

## Authentication (`/api/auth`)
- `POST /api/auth/signup` — Create user + org, start email verification, return mandatory TOTP QR enrollment data.
- `POST /api/auth/verify-email` — Consume SHA-256 hashed email verification token.
- `POST /api/auth/totp/verify-enrollment` — Verify first TOTP code, return 10 single-use recovery codes (shown once).
- `POST /api/auth/login` — Email + password + TOTP (or single-use recovery code). Sets HttpOnly access/refresh cookies and CSRF cookie.
- `POST /api/auth/refresh` — Rotate refresh token and issue new access cookie.
- `POST /api/auth/logout` — Revoke current session and clear cookies.
- `GET /api/auth/me` — Active user, organization, memberships, and role.
- `GET /api/auth/sessions` — List active sessions.
- `DELETE /api/auth/sessions/:id` — Revoke a specific session.

## Organizations (`/api/organizations`)
- `GET /api/organizations/current` — Org settings, members, and cryptography status.
- `PATCH /api/organizations/current` — (`Owner`) Update org name/thresholds.
- `PATCH /api/organizations/members/:membershipId` — (`Owner` + `X-TOTP-Code`) Update role/permissions.

## Environments (`/api/environments`)
- `GET /api/environments` — Search, filter by tier, sort, paginate.
- `POST /api/environments` — (`Owner`/`Admin`) Create environment.
- `PATCH /api/environments/:id` — (`Owner`/`Admin`) Update environment.
- `DELETE /api/environments/:id` — (`Owner`/`Admin`) Delete unused environment.

## Devices (`/api/devices`)
- `GET /api/devices` — Search, filter by env/pairing state, sort, paginate.
- `POST /api/devices` — (`Owner`/`Admin`) Register device and return one-time pairing token (shown once).
- `GET /api/devices/:deviceId` — Full device detail (config, services, incidents, commands, audit).
- `GET /api/devices/:deviceId/metrics` — Historical metric samples (`rangeMinutes`, `limit`).
- `PUT /api/devices/:deviceId/configuration` — (`Owner`/`Admin`) Save collector toggles, loopback Nginx URL, approved services, and `allowServiceControl`.
- `POST /api/devices/:deviceId/pairing-token` — (`Owner`/`Admin` + `X-TOTP-Code`) Re-issue pairing token.
- `POST /api/devices/:deviceId/rotate-credential` — (`Owner`/`Admin` + `X-TOTP-Code`) Invalidate credential and issue rotation token.
- `POST /api/devices/:deviceId/revoke` — (`Owner`/`Admin` + `X-TOTP-Code`) Revoke device and disconnect WebSocket immediately.

## Commands (`/api/commands`)
- `GET /api/commands` — List command history.
- `POST /api/commands` — (`Owner`/`Admin`, or permitted `Operator` + `X-TOTP-Code`) Create signed short-lived command for `status|start|stop|restart` on an approved service. Blocked on `SIMULATED` devices.
- `GET /api/commands/:commandId` — Single command detail.

## Overview, Services, Incidents, Audit, Notifications
- `GET /api/overview` — KPI summary, environment breakdown, recent incidents & audit.
- `GET /api/services` — Approved monitored systemd services across org.
- `GET /api/incidents` / `PATCH /api/incidents/:id` — View, acknowledge, resolve incidents.
- `GET /api/audit` — Paginated, filterable append-only audit logs.
- `GET /api/notifications` / `POST /api/notifications/:id/read`.

## Agent Endpoints (`/api/agent` & `/ws/agent`)
- `POST /api/agent/pair` — Public, rate-limited atomic one-time pairing token exchange.
- `GET /api/agent/config` — Fetch Master-approved `MonitoringConfiguration`.
- `POST /api/agent/heartbeat` — Update last-seen timestamp and receive queued commands (HTTPS fallback).
- `POST /api/agent/telemetry` — Idempotent telemetry ingestion (`sampleId`), filtered by enabled collectors.
- `POST /api/agent/commands/:commandId/result` — Report `executing|succeeded|failed|rejected` result.
- `WSS /ws/agent` — Persistent authenticated WebSocket for instant command delivery.
