import cors from 'cors';
import { Router } from 'express';
import { z } from 'zod';
import { SEVERITIES } from '../config/constants.js';
import { authEnabled as envAuthEnabled, env } from '../config/env.js';
import { getAdminStats, isAdmin } from '../services/admin.js';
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
export function createApiRouter({ authEnabled = envAuthEnabled } = {}) {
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

  // Who is asking was decided by the access middleware (res.locals.access); every read below
  // is limited to what that person may see.
  router.get('/me', (_req, res) => {
    const { user, repoIds, truncated, degraded, demoRepos } = res.locals.access;
    res.json({
      data: {
        authEnabled,
        user,
        repoCount: repoIds.length,
        accessTruncated: truncated,
        accessDegraded: degraded,
        demoRepos,
        isAdmin: isAdmin(user),
      },
    });
  });

  router.get('/reviews', validateQuery(listQuery), async (_req, res) => {
    res.json(await listReviews(res.locals.query, res.locals.access));
  });

  router.get('/reviews/:id', validateParams(idParams), async (_req, res) => {
    // A review outside the caller's scope is reported exactly like a missing one.
    const review = await getReview(res.locals.params.id, res.locals.access);
    if (!review) return res.status(404).json(errorBody('NOT_FOUND', 'Review not found'));
    return res.json({ data: review });
  });

  router.get('/stats', async (_req, res) => {
    res.json({ data: await getStats(res.locals.access) });
  });

  // Operators only. Everyone else, signed in or not, gets the same 404 as an unknown URL.
  router.get('/admin/stats', async (_req, res) => {
    if (!isAdmin(res.locals.access.user)) {
      return res.status(404).json(errorBody('NOT_FOUND', 'Not found'));
    }
    return res.json({ data: await getAdminStats() });
  });

  return router;
}
