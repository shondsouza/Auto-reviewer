import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { drainReviewQueue } from './services/enqueueReview.js';
import { connectDb, disconnectDb } from './store/index.js';

try {
  await connectDb(env.MONGODB_URI);
} catch (err) {
  // Fail fast: a server that cannot save reviews should not accept webhooks.
  logger.fatal({ err }, 'could not connect to MongoDB');
  process.exit(1);
}
logger.info('connected to MongoDB');

const server = createApp().listen(env.PORT, () => {
  logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, 'pr-sentinel server listening');
});

// Render sends SIGTERM on deploys: stop taking requests, let the running review finish,
// then close the database.
async function shutdown(signal) {
  logger.info({ signal }, 'shutting down');
  server.close();
  await drainReviewQueue(25000);
  await disconnectDb();
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
