import express from 'express';
import { createHealthRouter } from './routes/health.js';
import { logger } from './config/logger.js';

/**
 * Build the Express app. Does not listen, so tests can drive it with Supertest.
 * @returns {import('express').Express}
 */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use(createHealthRouter());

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
