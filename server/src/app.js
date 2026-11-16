import express from 'express';
import { createHealthRouter } from './routes/health.js';
import { logger } from './config/logger.js';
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

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  // Express recognises error middleware by its 4-argument signature.
  app.use((err, _req, res, _next) => {
    logger.error({ err }, 'unhandled request error');
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
  });

  return app;
}
