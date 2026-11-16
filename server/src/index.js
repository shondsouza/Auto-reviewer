import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { drainReviewQueue } from './services/enqueueReview.js';

const server = createApp().listen(env.PORT, () => {
  logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, 'pr-sentinel server listening');
});

// Render sends SIGTERM on deploys; finish in-flight requests before exiting.
// Phase 8 extends this to also close the DB.
async function shutdown(signal) {
  logger.info({ signal }, 'shutting down');
  server.close();
  await drainReviewQueue(25000);
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
