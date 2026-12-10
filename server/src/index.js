import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { drainReviewQueue, resumeReviewJobs } from './services/enqueueReview.js';
import { backfillRepoIds } from './services/backfillRepoIds.js';
import { recoverMissedDeliveries } from './services/recoverDeliveries.js';
import { backfillExpiry, connectDb, disconnectDb, failInterruptedReviews } from './store/index.js';

const SHUTDOWN_DEADLINE_MS = 28_000; // Render kills the process 30 s after SIGTERM

// Last line of defence: log and exit rather than keep running in an unknown state.
// The host (Render) restarts the process.
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'unhandled promise rejection');
  process.exit(1);
});
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaught exception');
  process.exit(1);
});

try {
  await connectDb(env.MONGODB_URI);
} catch (err) {
  // Fail fast: a server that cannot save reviews should not accept webhooks.
  logger.fatal({ err }, 'could not connect to MongoDB');
  process.exit(1);
}
logger.info('connected to MongoDB');
// Reviews saved before retention existed get an expiry date; failure here must not stop start-up.
backfillExpiry(env.REVIEW_RETENTION_DAYS).catch((err) =>
  logger.warn({ err }, 'expiry backfill failed'),
);
// A review the last shutdown cut off would otherwise show "in progress" until retention deletes it.
failInterruptedReviews()
  .then((count) => count > 0 && logger.info({ count }, 'marked interrupted reviews as failed'))
  .catch((err) => logger.warn({ err }, 'could not mark interrupted reviews'));

// Jobs the last process accepted (answered 202) but did not finish are stored: run them now.
resumeReviewJobs()
  .then((count) => count > 0 && logger.info({ count }, 're-queued unfinished review jobs'))
  .catch((err) => logger.warn({ err }, 'could not re-queue unfinished review jobs'));

const server = createApp().listen(env.PORT, () => {
  logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, 'AutoReviewer server listening');
  // Only in production: locally, smee delivers reliably and redelivering would surprise you.
  if (env.NODE_ENV === 'production') void recoverMissedDeliveries();
  // Reviews saved before login existed have no repository id, so nobody can see them until this runs.
  void backfillRepoIds();
});

let shuttingDown = false;

// Render sends SIGTERM on deploys: stop taking requests, let the running review finish,
// then close the database. A timer guarantees we exit even if something hangs.
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  setTimeout(() => process.exit(1), SHUTDOWN_DEADLINE_MS).unref();
  server.close();
  await drainReviewQueue(SHUTDOWN_DEADLINE_MS - 3000);
  await disconnectDb();
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
