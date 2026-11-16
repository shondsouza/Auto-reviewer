import { Router } from 'express';

/**
 * Router for GET /health. Used by Render and uptime checks; keep it cheap and unauthenticated.
 * (A `db` connection field is added in Phase 6 when the store module exists.)
 * @returns {import('express').Router}
 */
export function createHealthRouter() {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', uptimeSeconds: Math.round(process.uptime()) });
  });
  return router;
}
