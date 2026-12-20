import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import { requireCsrf } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { orgsRouter } from './routes/orgs.js';
import { environmentsRouter } from './routes/environments.js';
import { devicesRouter } from './routes/devices.js';
import { commandsRouter } from './routes/commands.js';
import { auditRouter } from './routes/audit.js';
import { incidentsRouter } from './routes/incidents.js';
import { overviewRouter } from './routes/overview.js';
import { notificationsRouter } from './routes/notifications.js';
import { agentRouter } from './routes/agent.js';
import { ServiceState } from './models/ServiceState.js';
import { requireAuth } from './middleware/auth.js';
import { asyncHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes(origin)) return callback(null, true);
        const err = new Error(`Origin not permitted by CORS policy: ${origin}`);
        err.statusCode = 403;
        err.code = 'CORS_FORBIDDEN';
        return callback(err);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-CSRF-Token',
        'X-TOTP-Code',
        'X-Organization-Id',
        'X-Nexus-Device-Id',
        'X-Nexus-Timestamp',
        'X-Nexus-Nonce',
        'X-Nexus-Signature',
      ],
    })
  );

  app.use(
    express.json({
      limit: '512kb',
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(cookieParser());

  // Health endpoint (unauthenticated, for Render health checks)
  app.use('/api/health', healthRouter);

  // Agent endpoints use device credentials + optional HMAC, not browser CSRF cookies
  app.use('/api/agent', agentRouter);

  // General rate limit + CSRF check for browser-facing API routes
  app.use('/api', apiRateLimiter);
  app.use('/api/auth', authRouter);

  app.use('/api/organizations', requireCsrf, orgsRouter);
  app.use('/api/environments', requireCsrf, environmentsRouter);
  app.use('/api/devices', requireCsrf, devicesRouter);
  app.use('/api/commands', requireCsrf, commandsRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/incidents', requireCsrf, incidentsRouter);
  app.use('/api/overview', overviewRouter);
  app.use('/api/notifications', requireCsrf, notificationsRouter);

  app.get(
    '/api/services',
    requireAuth,
    asyncHandler(async (req, res) => {
      const filter = { organizationId: req.organizationId };
      if (req.query.deviceId) filter.deviceId = String(req.query.deviceId);
      const services = await ServiceState.find(filter).sort({ serviceName: 1, deviceId: 1 });
      res.json({ services });
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
