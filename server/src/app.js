import express from 'express';
import { createApiRouter } from './routes/api.js';
import { createHealthRouter } from './routes/health.js';
import { errorHandler, notFound } from './routes/middleware.js';
import { createWebhookRouter } from './webhook/router.js';
import { enqueueReview } from './services/enqueueReview.js';
import { isDbConnected as storeIsDbConnected } from './store/index.js';

/**
 * Build the Express app. Does not listen, so tests can drive it with Supertest.
 * @param {{ onReviewJob?: (job: import('./services/enqueueReview.js').ReviewJob) => void,
 *           isDbConnected?: () => boolean }} [deps]
 *   injectable so tests can observe jobs without running the pipeline or needing a database
 * @returns {import('express').Express}
 */
export function createApp({
  onReviewJob = enqueueReview,
  isDbConnected = storeIsDbConnected,
} = {}) {
  const app = express();
  app.disable('x-powered-by');

  app.use(createHealthRouter({ isDbConnected }));
  app.use(createWebhookRouter({ onReviewJob }));
  app.use('/api', createApiRouter());

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
