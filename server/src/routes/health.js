import { Router } from 'express';

/**
 * Router for GET /health. Used by Render and uptime checks; keep it cheap and unauthenticated.
 * Always answers 200 so an uptime pinger keeps working; `status` says whether the database is reachable.
 * @param {{ isDbConnected: () => boolean }} deps
 * @returns {import('express').Router}
 */
export function createHealthRouter({ isDbConnected }) {
  const router = Router();
  router.get('/health', (_req, res) => {
    const db = isDbConnected();
    res.json({
      status: db ? 'ok' : 'degraded',
      uptimeSeconds: Math.round(process.uptime()),
      db: db ? 'connected' : 'disconnected',
    });
  });
  return router;
}
