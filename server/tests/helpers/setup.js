import path from 'node:path';
import nock from 'nock';
import { afterEach, beforeAll } from 'vitest';

// Fake, non-secret values so modules that import config/env.js work in tests.
Object.assign(process.env, {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  CLIENT_ORIGIN: 'http://localhost:5173',
  MONGODB_URI: 'mongodb://localhost:27017/test',
  GITHUB_APP_ID: '12345',
  GITHUB_PRIVATE_KEY: 'test-private-key',
  GITHUB_WEBHOOK_SECRET: 'test-webhook-secret',
  GROQ_API_KEY: 'test-groq-key',
  GROQ_MODEL: 'test-groq-model',
  GEMINI_API_KEY: 'test-gemini-key',
  GEMINI_MODEL: 'test-gemini-model',
});

// mongodb-memory-server looks for its mongod binary relative to the current working
// directory, so running tests from the repo root missed the cache. Pin it explicitly.
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(
  import.meta.dirname,
  '../../node_modules/.cache/mongodb-memory-server',
);

// Tests must never touch the real network. Open exceptions: localhost (Supertest,
// mongodb-memory-server) and fastdl.mongodb.org, used only for the one-time mongod
// binary download on a fresh checkout.
beforeAll(() => {
  nock.disableNetConnect();
  nock.enableNetConnect(/(127\.0\.0\.1|localhost|fastdl\.mongodb\.org)/);
});

afterEach(() => {
  nock.cleanAll();
});
