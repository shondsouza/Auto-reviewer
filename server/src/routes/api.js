import cors from 'cors';
import { Router } from 'express';
import { z } from 'zod';
import { SEVERITIES } from '../config/constants.js';
import { env } from '../config/env.js';
import { getReview, getStats, listReviews } from '../services/dashboard.js';
import { errorBody, validateParams, validateQuery } from './middleware.js';

// "?repo=" (empty) means "no filter", not "an empty repo name".
const optional = (schema) => z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

const listQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  repo: optional(z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'Must look like owner/name')),
  severity: optional(z.enum(SEVERITIES)),
});

const idParams = z.object({
  id: z.string().regex(/^[0-9a-f]{24}$/i, 'Must be a 24-character hex id'),
});

/**
 * Router for the dashboard API: GET /api/reviews, /api/reviews/:id and /api/stats.
 * Read-only. CORS allows only the dashboard's origin.
 * @returns {import('express').Router}
 */
export function createApiRouter() {
  const router = Router();
  // Echo the origin back only when it is the dashboard's. (A fixed `origin` string would be
  // sent to every caller; browsers would still block it, but the header should not lie.)
  // The configured value may have a trailing slash; browsers never send one.
  const allowed = env.CLIENT_ORIGIN.replace(/\/$/, '');
  router.use(
    cors({
      origin: (origin, done) => done(null, origin === allowed ? origin : false),
      methods: ['GET'],
    }),
  );

  router.get('/reviews', validateQuery(listQuery), async (_req, res) => {
    res.json(await listReviews(res.locals.query));
  });

  router.get('/reviews/:id', validateParams(idParams), async (_req, res) => {
    const review = await getReview(res.locals.params.id);
    if (!review) return res.status(404).json(errorBody('NOT_FOUND', 'Review not found'));
    return res.json({ data: review });
  });

  router.get('/stats', async (_req, res) => {
    res.json({ data: await getStats() });
  });

  return router;
}
