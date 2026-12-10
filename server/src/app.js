import express from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { authEnabled as envAuthEnabled, env } from './config/env.js';
import { createAccessMiddleware } from './routes/access.js';
import { createApiRouter } from './routes/api.js';
import { createAuthRouter } from './routes/auth.js';
import { createHealthRouter } from './routes/health.js';
import { errorBody, errorHandler, notFound } from './routes/middleware.js';
import { applyAccessChange } from './services/accessChanges.js';
import { enqueueReview } from './services/enqueueReview.js';
import { isDbConnected as storeIsDbConnected } from './store/index.js';
import { createWebhookRouter } from './webhook/router.js';

const API_WINDOW_MS = 15 * 60 * 1000;

/**
 * Build the Express app. Does not listen, so tests can drive it with Supertest.
 * @param {{ onReviewJob?: (job: import('./services/enqueueReview.js').ReviewJob) => boolean | void | Promise<boolean | void>,
 *           onAccessChange?: (change: import('./services/accessChanges.js').AccessChange) => Promise<void>,
 *           onFeedback?: (pr: object) => void, reviewsPaused?: boolean, isDbConnected?: () => boolean, apiRateLimit?: number, demoRepos?: string[],
 *           authEnabled?: boolean }} [deps]
 *   injectable so tests can observe jobs without running the pipeline or needing a database
 * @returns {import('express').Express}
 */
export function createApp({
  onReviewJob = enqueueReview,
  onAccessChange = applyAccessChange,
  onFeedback,
  reviewsPaused = env.REVIEWS_PAUSED,
  isDbConnected = storeIsDbConnected,
  apiRateLimit = 300,
  demoRepos = env.PUBLIC_DEMO_REPOS,
  authEnabled = envAuthEnabled,
} = {}) {
  const app = express();
  // Render puts one proxy in front of the app; trusting exactly that many gives the rate limiter the
  // real client IP. (Trusting more hops than exist would let clients spoof X-Forwarded-For.)
  // Behind the dashboard host's proxy there may be two; TRUST_PROXY_HOPS is set after checking.
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.disable('x-powered-by');
  // Security headers. This server only returns JSON, so the strictest content policy is fine.
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"] } } }));

  app.use(createHealthRouter({ isDbConnected }));
  // No IP rate limit on the webhook: every request must carry a valid HMAC signature, and
  // GitHub delivers from shared addresses.
  app.use(createWebhookRouter({ onReviewJob, onAccessChange, onFeedback, reviewsPaused }));
  const tooMany = (_req, res) =>
    res.status(429).json(errorBody('RATE_LIMITED', 'Too many requests, please try again later'));
  // Everything under /auth and /api depends on who is asking and travels through the dashboard
  // host's proxy, so no browser or CDN may store it or serve one person's answer to another.
  const noStore = (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.vary('Cookie');
    next();
  };
  // Login endpoints call GitHub, so they get their own small limit per address.
  app.use(
    '/auth',
    noStore,
    rateLimit({
      windowMs: API_WINDOW_MS,
      limit: 60,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: tooMany,
    }),
    createAuthRouter({ authEnabled }),
  );
  app.use(
    '/api',
    noStore,
    createAccessMiddleware({ demoRepos, authEnabled }),
    rateLimit({
      windowMs: API_WINDOW_MS,
      limit: apiRateLimit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      // Signed-in users have their own bucket; everyone else is counted by address.
      keyGenerator: (req, res) => {
        const key = res.locals.access?.rateKey ?? `ip:${req.ip}`;
        return key.startsWith('ip:') ? ipKeyGenerator(key.slice(3)) : key;
      },
      handler: tooMany,
    }),
    createApiRouter({ authEnabled }),
  );

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
