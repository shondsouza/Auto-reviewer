import cors from 'cors';
import express, { Router } from 'express';
import { z } from 'zod';
import { SEVERITIES } from '../config/constants.js';
import { authEnabled as envAuthEnabled, env } from '../config/env.js';
import { getAdminStats, isAdmin } from '../services/admin.js';
import { getReview, getStats, listReviews } from '../services/dashboard.js';
import { pingVisit, trackVisit } from '../services/visits.js';
import { errorBody, validateBody, validateParams, validateQuery } from './middleware.js';

// "?repo=" (empty) means "no filter", not "an empty repo name".
const optional = (schema) => z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

const listQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  repo: optional(z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'Must look like owner/name')),
  severity: optional(z.enum(SEVERITIES)),
});

// Optional details the browser reports. A value in an unexpected shape is dropped rather than
// failing the whole visit.
const detail = (schema) => schema.optional().catch(undefined);

const visitId = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);
const utmTag = detail(z.string().trim().min(1).max(100));

const visitBody = z.object({
  path: z.string().startsWith('/').max(200),
  referrer: detail(z.string().max(2000)),
  entry: detail(z.boolean()),
  // An IANA zone such as "Asia/Kolkata", "1920x1080", and a language tag such as "en-IN".
  timezone: detail(
    z
      .string()
      .max(64)
      .regex(/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,2}$/),
  ),
  screen: detail(z.string().regex(/^\d{2,5}x\d{2,5}$/)),
  language: detail(z.string().regex(/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/)),
  // The random id this browser tab keeps for one visit, and campaign tags from the first URL.
  visit: detail(visitId),
  utm: detail(
    z.object({
      source: utmTag,
      medium: utmTag,
      campaign: utmTag,
      term: utmTag,
      content: utmTag,
    }),
  ),
});

// The browser checking in while the tab is visible: total visible time so far, in ms.
const pingBody = z.object({
  visit: visitId,
  activeMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60 * 1000),
});

const idParams = z.object({
  id: z.string().regex(/^[0-9a-f]{24}$/i, 'Must be a 24-character hex id'),
});

/**
 * Router for the dashboard API: GET /api/reviews, /api/reviews/:id and /api/stats, plus
 * POST /api/visit (anonymous page-view counting). CORS allows only the dashboard's origin.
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
    // The admin flag is reported once, below, not inside `user`.
    const { isAdmin: _flag, ...publicUser } = user ?? {};
    res.json({
      data: {
        authEnabled,
        user: user ? publicUser : null,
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

  // One page view, sent by the site itself. Only JSON bodies are read, so another site cannot
  // post here from a browser without a CORS preflight, which it fails. Admins are not counted.
  // Logged per view: time, masked address, location, browser, OS, device, screen size,
  // timezone, language and the GitHub login when signed in. Nothing but the count when the
  // browser sends Global Privacy Control or Do Not Track.
  router.post(
    '/visit',
    express.json({ limit: '4kb' }),
    validateBody(visitBody),
    async (req, res) => {
      if (!isAdmin(res.locals.access.user)) {
        await trackVisit({
          ...res.locals.body,
          ip: req.ip,
          userAgent: req.get('user-agent'),
          headers: req.headers,
          login: res.locals.access.user?.login ?? null,
        });
      }
      res.status(204).end();
    },
  );

  router.post(
    '/visit/ping',
    express.json({ limit: '1kb' }),
    validateBody(pingBody),
    async (req, res) => {
      if (!isAdmin(res.locals.access.user)) {
        await pingVisit({ ...res.locals.body, userAgent: req.get('user-agent') });
      }
      res.status(204).end();
    },
  );

  return router;
}
