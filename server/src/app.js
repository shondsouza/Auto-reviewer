import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { createApiRouter } from './routes/api.js';
import { createHealthRouter } from './routes/health.js';
import { errorBody, errorHandler, notFound } from './routes/middleware.js';
import { enqueueReview } from './services/enqueueReview.js';
import { isDbConnected as storeIsDbConnected } from './store/index.js';
import { createWebhookRouter } from './webhook/router.js';

const API_WINDOW_MS = 15 * 60 * 1000;

/**
 * Build the Express app. Does not listen, so tests can drive it with Supertest.
 * @param {{ onReviewJob?: (job: import('./services/enqueueReview.js').ReviewJob) => void,
 *           isDbConnected?: () => boolean, apiRateLimit?: number }} [deps]
 *   injectable so tests can observe jobs without running the pipeline or needing a database
 * @returns {import('express').Express}
 */
export function createApp({
  onReviewJob = enqueueReview,
  isDbConnected = storeIsDbConnected,
  apiRateLimit = 300,
} = {}) {
  const app = express();
  // Render puts exactly one proxy in front of the app; trusting it gives the rate limiter the
  // real client IP. (Trusting more hops would let clients spoof X-Forwarded-For.)
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // Security headers. This server only returns JSON, so the strictest content policy is fine.
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"] } } }));

  app.use(createHealthRouter({ isDbConnected }));
  // No IP rate limit on the webhook: every request must carry a valid HMAC signature, and
  // GitHub delivers from shared addresses.
  app.use(createWebhookRouter({ onReviewJob }));
  app.use(
    '/api',
    rateLimit({
      windowMs: API_WINDOW_MS,
      limit: apiRateLimit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) =>
        res
          .status(429)
          .json(errorBody('RATE_LIMITED', 'Too many requests, please try again later')),
    }),
    createApiRouter(),
  );

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
