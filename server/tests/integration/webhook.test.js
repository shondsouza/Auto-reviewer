import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadFixture, postWebhook, sign } from '../helpers/webhook.js';

describe('POST /webhooks/github', () => {
  let onReviewJob;
  let app;
  beforeEach(() => {
    onReviewJob = vi.fn();
    app = createApp({ onReviewJob });
  });

  it('accepts a validly signed pull_request.opened with 202 and enqueues a job', async () => {
    const res = await postWebhook(app, loadFixture('pull_request.opened'), { delivery: 'abc' });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ status: 'queued' });
    expect(onReviewJob).toHaveBeenCalledOnce();
    expect(onReviewJob).toHaveBeenCalledWith({
      deliveryId: 'abc',
      installationId: 987654,
      repoId: 1296269,
      repoPrivate: false,
      owner: 'octocat',
      repo: 'hello-world',
      prNumber: 42,
      prTitle: 'Add user lookup endpoint',
      prUrl: 'https://github.com/octocat/hello-world/pull/42',
      author: 'octocat',
      headSha: '9fceb02d0ae598e95dc970b74767f19372d61af8',
    });
  });

  it('puts the repository id and privacy flag on the job (access control is by id)', async () => {
    const payload = loadFixture('pull_request.opened');
    payload.repository.id = 4242;
    payload.repository.private = true;
    await postWebhook(app, payload, { delivery: 'priv-1' });
    expect(onReviewJob).toHaveBeenCalledWith(
      expect.objectContaining({ repoId: 4242, repoPrivate: true }),
    );
  });

  it('treats a payload without repository.private as private (fail closed)', async () => {
    const payload = loadFixture('pull_request.opened');
    delete payload.repository.private;
    await postWebhook(app, payload, { delivery: 'priv-missing' });
    expect(onReviewJob).toHaveBeenCalledWith(expect.objectContaining({ repoPrivate: true }));
  });

  it('rejects a pull_request payload without a repository id', async () => {
    const payload = loadFixture('pull_request.opened');
    delete payload.repository.id;
    const res = await postWebhook(app, payload, { delivery: 'no-id' });
    expect(res.status).toBe(400);
    expect(onReviewJob).not.toHaveBeenCalled();
  });

  it.each(['synchronize', 'reopened'])('accepts the %s action', async (action) => {
    const res = await postWebhook(app, { ...loadFixture('pull_request.opened'), action });
    expect(res.status).toBe(202);
  });

  describe('signature verification', () => {
    const payload = () => loadFixture('pull_request.opened');

    it('rejects a wrong signature with 401', async () => {
      const bad = sign(JSON.stringify(payload()), 'some-other-secret');
      const res = await postWebhook(app, payload(), { signature: bad });
      expect(res.status).toBe(401);
      expect(onReviewJob).not.toHaveBeenCalled();
    });

    it('rejects a missing signature with 401', async () => {
      const res = await postWebhook(app, payload(), { signature: null });
      expect(res.status).toBe(401);
    });

    it('rejects a malformed signature with 401', async () => {
      const res = await postWebhook(app, payload(), { signature: 'sha256=zzz' });
      expect(res.status).toBe(401);
    });

    it('rejects a body that was changed after signing', async () => {
      const signature = sign(JSON.stringify(payload()));
      const tampered = { ...payload(), number: 43 };
      const res = await postWebhook(app, tampered, { signature });
      expect(res.status).toBe(401);
      expect(onReviewJob).not.toHaveBeenCalled();
    });

    it('rejects an empty body with 401', async () => {
      const res = await postWebhook(app, '', { signature: sign('') });
      expect(res.status).toBe(401);
    });
  });

  describe('ignored events', () => {
    it('ignores non pull_request events with 200', async () => {
      const res = await postWebhook(app, { zen: 'Keep it logically awesome.' }, { event: 'ping' });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ignored', reason: 'unsupported_event' });
      expect(onReviewJob).not.toHaveBeenCalled();
    });

    it.each(['labeled', 'edited'])('ignores the %s action with 200', async (action) => {
      const res = await postWebhook(app, { ...loadFixture('pull_request.opened'), action });
      expect(res.status).toBe(200);
      expect(res.body.reason).toBe('unsupported_action');
      expect(onReviewJob).not.toHaveBeenCalled();
    });
  });

  describe('duplicate deliveries', () => {
    it('ignores a repeated X-GitHub-Delivery id', async () => {
      const payload = loadFixture('pull_request.opened');
      const first = await postWebhook(app, payload, { delivery: 'same' });
      const second = await postWebhook(app, payload, { delivery: 'same' });
      expect(first.status).toBe(202);
      expect(second.status).toBe(200);
      expect(second.body).toEqual({ status: 'ignored', reason: 'duplicate_delivery' });
      expect(onReviewJob).toHaveBeenCalledOnce();
    });

    it('does not treat different delivery ids as duplicates', async () => {
      const payload = loadFixture('pull_request.opened');
      await postWebhook(app, payload, { delivery: 'one' });
      const res = await postWebhook(app, payload, { delivery: 'two' });
      expect(res.status).toBe(202);
      expect(onReviewJob).toHaveBeenCalledTimes(2);
    });

    it('answers 503 when the review queue refused the job, and accepts the redelivery', async () => {
      // Shutdown: the queue is closed but kept-alive connections still deliver webhooks.
      onReviewJob.mockReturnValueOnce(false);
      const payload = loadFixture('pull_request.opened');
      const refused = await postWebhook(app, payload, { delivery: 'during-shutdown' });
      expect(refused.status).toBe(503);
      expect(refused.body.error.code).toBe('SERVICE_UNAVAILABLE');

      // The id was not kept as handled, so start-up recovery's redelivery is queued.
      const retry = await postWebhook(app, payload, { delivery: 'during-shutdown' });
      expect(retry.status).toBe(202);
      expect(onReviewJob).toHaveBeenCalledTimes(2);
    });

    it('answers 500 when the job could not be stored, and accepts the redelivery', async () => {
      // A 202 promises the job survives a restart; without the database that cannot be kept.
      onReviewJob.mockRejectedValueOnce(new Error('db down'));
      const payload = loadFixture('pull_request.opened');
      const failed = await postWebhook(app, payload, { delivery: 'db-down' });
      expect(failed.status).toBe(500);
      expect(failed.body.error.code).toBe('INTERNAL_ERROR');

      const retry = await postWebhook(app, payload, { delivery: 'db-down' });
      expect(retry.status).toBe(202);
      expect(onReviewJob).toHaveBeenCalledTimes(2);
    });

    it('does not burn a delivery id on an invalid payload, so GitHub can redeliver', async () => {
      const bad = { ...loadFixture('pull_request.opened'), number: 'nope' };
      expect((await postWebhook(app, bad, { delivery: 'retry-me' })).status).toBe(400);
      const ok = await postWebhook(app, loadFixture('pull_request.opened'), {
        delivery: 'retry-me',
      });
      expect(ok.status).toBe(202);
    });
  });

  describe('invalid payloads', () => {
    it('returns 400 for a reviewable action with missing fields', async () => {
      const res = await postWebhook(app, { action: 'opened', number: 1 });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(onReviewJob).not.toHaveBeenCalled();
    });

    it('returns 400 for a malformed head sha', async () => {
      const payload = loadFixture('pull_request.opened');
      payload.pull_request.head.sha = 'not-a-sha';
      expect((await postWebhook(app, payload)).status).toBe(400);
    });

    it('returns 400 for a signed body that is not JSON', async () => {
      const res = await postWebhook(app, '{not json');
      expect(res.status).toBe(400);
    });
  });
});
