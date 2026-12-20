import http from 'node:http';
import { createApp } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { attachWebSocketHub } from './services/wsHub.js';
import { assertPqPolicySatisfied } from './crypto/pqProvider.js';
import { logger } from './services/logger.js';

async function bootstrap() {
  const cryptoStatus = assertPqPolicySatisfied();
  logger.info('Cryptography capability check', {
    activeTransport: cryptoStatus.status.activeTransport,
    pqHybridActive: cryptoStatus.status.pqHybridActive,
    targetProfile: cryptoStatus.targetProfile,
  });

  if (env.MONGODB_URI) {
    await connectDB(env.MONGODB_URI);
  } else {
    logger.warn('MONGODB_URI not set; starting HTTP server in degraded mode for local inspection only.');
  }

  const app = createApp();
  const server = http.createServer(app);
  attachWebSocketHub(server);

  server.listen(env.PORT, () => {
    logger.info('NEXUS Master Server listening', {
      port: env.PORT,
      env: env.NODE_ENV,
      smtpConfigured: env.smtpConfigured,
    });
  });

  const shutdown = async (signal) => {
    logger.info(`Received ${signal}; shutting down gracefully`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Fatal server startup error', { error: err.message });
  process.exit(1);
});
