import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import nock from 'nock';
import { startTestDb } from '../helpers/mongo.js';

// Smoke tests proving the test tooling works; later phases build on these helpers.
describe('nock', () => {
  it('blocks real network access', async () => {
    await expect(fetch('https://api.github.com/zen')).rejects.toThrow();
  });

  it('intercepts mocked HTTP calls', async () => {
    nock('https://api.example.test').get('/ping').reply(200, { pong: true });
    const res = await fetch('https://api.example.test/ping');
    expect(await res.json()).toEqual({ pong: true });
  });
});

describe('mongodb-memory-server', () => {
  let db;
  beforeAll(async () => {
    db = await startTestDb();
  });
  afterAll(async () => {
    await db.stop();
  });

  it('connects and round-trips a document', async () => {
    const Thing = mongoose.model('Thing', new mongoose.Schema({ name: String }));
    await Thing.create({ name: 'a' });
    expect(await Thing.countDocuments()).toBe(1);
  });
});
