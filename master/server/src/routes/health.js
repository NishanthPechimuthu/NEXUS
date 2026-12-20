import { Router } from 'express';
import { getDbStatus } from '../config/db.js';
import { getCryptoStatusForApi } from '../crypto/pqProvider.js';
import { getConnectedAgentCount } from '../services/wsHub.js';
import { env } from '../config/env.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const db = getDbStatus();
  const cryptoStatus = getCryptoStatusForApi();

  res.status(db.connected || !env.isProd ? 200 : 503).json({
    status: db.connected ? 'ok' : 'degraded',
    service: 'nexus-master-api',
    version: '1.0.0',
    uptimeSeconds: Math.round(process.uptime()),
    database: db,
    wsConnectedAgents: getConnectedAgentCount(),
    smtpConfigured: env.smtpConfigured,
    cryptography: {
      activeTransport: cryptoStatus.status.activeTransport,
      pqHybridActive: cryptoStatus.status.pqHybridActive,
      label: cryptoStatus.status.label,
    },
    timestamp: new Date().toISOString(),
  });
});
