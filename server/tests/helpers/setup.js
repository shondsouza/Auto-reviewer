import { generateKeyPairSync } from 'node:crypto';
import path from 'node:path';
import nock from 'nock';
import { afterEach, beforeAll } from 'vitest';

// The GitHub App signs a real JWT, so tests need a syntactically valid key. This one is
// generated fresh in memory and is worthless: it is not registered with any GitHub App.
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

// Fake, non-secret values so modules that import config/env.js work in tests.
Object.assign(process.env, {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  CLIENT_ORIGIN: 'http://localhost:5173',
  MONGODB_URI: 'mongodb://localhost:27017/test',
  GITHUB_APP_ID: '12345',
  GITHUB_PRIVATE_KEY: privateKey,
  GITHUB_WEBHOOK_SECRET: 'test-webhook-secret',
  GROQ_API_KEY: 'test-groq-key',
  GROQ_MODEL: 'test-groq-model',
  GEMINI_API_KEY: 'test-gemini-key',
  GEMINI_MODEL: 'test-gemini-model',
  // Login is on in tests; the values are fake. No demo repositories unless a test passes some.
  GITHUB_CLIENT_ID: 'test-client-id',
  GITHUB_CLIENT_SECRET: 'test-client-secret',
  SESSION_SECRET: 'test-session-secret-0123456789abcdef0123456789',
  ADMIN_GITHUB_LOGINS: 'Boss, other-admin',
  // Space LLM requests by 1 ms in tests; the production default (2 s) would only slow them down.
  LLM_MIN_INTERVAL_MS: '1',
  // Short, so the "GitHub never answers" test finishes quickly; mocked replies are instant.
  GITHUB_TIMEOUT_MS: '400',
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
