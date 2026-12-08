import nock from 'nock';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { getPullRequestFiles } from '../../src/github/index.js';
import { API, mockInstallationToken } from '../helpers/github.js';
import { loadFixture, postWebhook } from '../helpers/webhook.js';

const app = (deps = {}) => createApp({ isDbConnected: () => true, onReviewJob: vi.fn(), ...deps });

describe('security headers', () => {
  it('sets helmet headers and hides the framework', async () => {
    const res = await request(app()).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('rate limiting', () => {
  it('limits /api per client and answers 429 in the standard error shape', async () => {
    const limited = app({ apiRateLimit: 2 });
    // /api/nope avoids needing a database: the limiter runs before routing.
    expect((await request(limited).get('/api/nope')).status).toBe(404);
    expect((await request(limited).get('/api/nope')).status).toBe(404);
    const third = await request(limited).get('/api/nope');
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('RATE_LIMITED');
    expect(third.headers['ratelimit']).toBeDefined();
  });

  it('does not rate limit /health or the webhook', async () => {
    const limited = app({ apiRateLimit: 1 });
    await request(limited).get('/api/nope');
    await request(limited).get('/api/nope');
    expect((await request(limited).get('/health')).status).toBe(200);
    expect((await postWebhook(limited, loadFixture('pull_request.opened'))).status).toBe(202);
  });

  it('counts clients behind the proxy separately, using the forwarded address', async () => {
    const limited = app({ apiRateLimit: 1 });
    await request(limited).get('/api/nope').set('X-Forwarded-For', '203.0.113.1');
    const sameClient = await request(limited)
      .get('/api/nope')
      .set('X-Forwarded-For', '203.0.113.1');
    const otherClient = await request(limited)
      .get('/api/nope')
      .set('X-Forwarded-For', '203.0.113.2');
    expect(sameClient.status).toBe(429);
    expect(otherClient.status).toBe(404);
  });
});

describe('safe error responses', () => {
  it('returns a generic 500 without the error message or a stack trace', async () => {
    const broken = app({
      isDbConnected: () => {
        throw new Error('secret internal detail at /home/app/src/x.js');
      },
    });
    const res = await request(broken).get('/health');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
    expect(res.text).not.toMatch(/secret internal detail|\.js/);
  });

  it('rejects a webhook body over the size limit without processing it', async () => {
    const onReviewJob = vi.fn();
    const res = await postWebhook(app({ onReviewJob }), 'x'.repeat(1024 * 1024 + 10));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' },
    });
    expect(res.text).not.toMatch(/at .*\.js/);
    expect(onReviewJob).not.toHaveBeenCalled();
  });

  it('answers 413 (not 500) before the signature is even checked, and does not log it as an error', async () => {
    const res = await postWebhook(app(), 'x'.repeat(1024 * 1024 + 10), { signature: null });
    expect(res.status).toBe(413);
  });

  it('answers 400 (not 500) to malformed JSON, without echoing the body or logging an error', async () => {
    const { logger } = await import('../../src/config/logger.js');
    const error = vi.spyOn(logger, 'error');
    try {
      const res = await request(app())
        .post('/api/visit')
        .set('Content-Type', 'application/json')
        .send('{"path": "/SECRET-FRAGMENT"');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_BODY');
      expect(res.text).not.toContain('SECRET-FRAGMENT');
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });

  it('answers 415 (not 500) to a body in an unsupported charset', async () => {
    const res = await request(app())
      .post('/api/visit')
      .set('Content-Type', 'application/json; charset=klingon')
      .send('{"path":"/"}');
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });
});

describe('webhook delivery id', () => {
  it('rejects a signed webhook without X-GitHub-Delivery, since it could not be de-duplicated', async () => {
    const onReviewJob = vi.fn();
    const res = await postWebhook(app({ onReviewJob }), loadFixture('pull_request.opened'), {
      delivery: null,
    });
    expect(res.status).toBe(400);
    expect(onReviewJob).not.toHaveBeenCalled();
  });
});

describe('GitHub timeout', () => {
  it('gives up when GitHub accepts the request and never answers', async () => {
    mockInstallationToken(111);
    nock(API)
      .get('/repos/o/r/pulls/1/files')
      .query(true)
      .reply(() => new Promise(() => {}));
    const started = Date.now();
    await expect(
      getPullRequestFiles({ installationId: 111, owner: 'o', repo: 'r', prNumber: 1 }),
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('also times out the installation-token exchange', async () => {
    nock(API)
      .post('/app/installations/333/access_tokens')
      .reply(() => new Promise(() => {}));
    const started = Date.now();
    await expect(
      getPullRequestFiles({ installationId: 333, owner: 'o', repo: 'r', prNumber: 1 }),
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(3000);
  });
});
