import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { ensureDemoWorkspace } from '../services/demoSeed.js';
import { logger } from '../services/logger.js';

async function run() {
  if (!env.ALLOW_DEMO_SEED) {
    throw new Error('Refusing to seed demo data: set ALLOW_DEMO_SEED=true explicitly.');
  }
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required to run seedDemo.');
  }

  await connectDB(env.MONGODB_URI);
  await ensureDemoWorkspace({ forceReseed: true });
  await disconnectDB();
}

run().catch(async (err) => {
  logger.error('Demo seed failed', { error: err.message });
  await disconnectDB();
  process.exit(1);
});
