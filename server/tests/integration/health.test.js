import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';

describe('GET /health', () => {
  it('returns ok when the database is connected', async () => {
    const res = await request(createApp({ isDbConnected: () => true })).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'connected' });
    expect(res.body.uptimeSeconds).toBeTypeOf('number');
  });

  it('reports degraded (still 200, for uptime pingers) when the database is down', async () => {
    const res = await request(createApp({ isDbConnected: () => false })).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'degraded', db: 'disconnected' });
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const res = await request(createApp({ isDbConnected: () => true })).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
