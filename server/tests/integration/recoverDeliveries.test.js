import nock from 'nock';
import { describe, expect, it } from 'vitest';
import { recoverMissedDeliveries } from '../../src/services/recoverDeliveries.js';
import { API } from '../helpers/github.js';

const NOW = new Date('2026-11-16T12:00:00Z');
const ago = (minutes) => new Date(NOW - minutes * 60_000).toISOString();
const delivery = (id, guid, statusCode, minutes, event = 'pull_request') => ({
  id,
  guid,
  event,
  status_code: statusCode,
  delivered_at: ago(minutes),
});

/**
 * Serve the delivery log (and, by delivery id, the payloads of single deliveries), and collect
 * the ids that get redelivered.
 */
function mockGitHub(deliveries, payloads = {}) {
  const redelivered = [];
  nock(API).get('/app/hook/deliveries').query(true).reply(200, deliveries);
  for (const [id, payload] of Object.entries(payloads)) {
    nock(API)
      .get(`/app/hook/deliveries/${id}`)
      .optionally()
      .reply(200, { id: Number(id), request: { headers: {}, payload } });
  }
  for (const { id } of deliveries) {
    nock(API)
      .post(`/app/hook/deliveries/${id}/attempts`)
      .optionally()
      .reply(202, () => {
        redelivered.push(id);
        return {};
      });
  }
  return redelivered;
}

describe('recoverMissedDeliveries', () => {
  it('redelivers recent pull_request deliveries that timed out or got a 5xx', async () => {
    const redelivered = mockGitHub([
      delivery(1, 'a', 502, 5),
      delivery(2, 'b', 0, 10),
      delivery(3, 'c', 202, 12),
    ]);
    expect(await recoverMissedDeliveries(NOW)).toBe(2);
    expect(redelivered).toEqual([1, 2]);
  });

  it('skips deliveries that succeeded, were rejected on purpose, are old, or are other events', async () => {
    const redelivered = mockGitHub([
      delivery(1, 'ok', 200, 5),
      delivery(2, 'rejected', 401, 5),
      delivery(3, 'old', 502, 120),
      delivery(4, 'ping', 502, 5, 'ping'),
    ]);
    expect(await recoverMissedDeliveries(NOW)).toBe(0);
    expect(redelivered).toEqual([]);
  });

  it('does not redeliver again once a redelivery of the same guid succeeded', async () => {
    const redelivered = mockGitHub([delivery(9, 'x', 200, 2), delivery(8, 'x', 502, 8)]);
    expect(await recoverMissedDeliveries(NOW)).toBe(0);
    expect(redelivered).toEqual([]);
  });

  it('asks once per guid when several attempts all failed', async () => {
    const redelivered = mockGitHub([delivery(9, 'x', 502, 2), delivery(8, 'x', 502, 8)]);
    expect(await recoverMissedDeliveries(NOW)).toBe(1);
    expect(redelivered).toEqual([9]);
  });

  describe('install / uninstall deliveries', () => {
    const REPOS = 'installation_repositories';
    const repoChange = (action, repoIds, installationId = 100) => ({
      action,
      installation: { id: installationId },
      [`repositories_${action}`]: repoIds.map((id) => ({ id })),
    });

    it('skips a failed repo removal when a later successful delivery added the repos back', async () => {
      // "removed" failed (DB down), then "added" succeeded: replaying the removal would delete the
      // re-added repo's reviews and block it. Listed oldest first on purpose: the code must not
      // depend on the API's order.
      const redelivered = mockGitHub(
        [delivery(1, 'removed', 500, 30, REPOS), delivery(2, 'added', 200, 20, REPOS)],
        { 1: repoChange('removed', [42]), 2: repoChange('added', [42]) },
      );
      expect(await recoverMissedDeliveries(NOW)).toBe(0);
      expect(redelivered).toEqual([]);
    });

    it('still replays a removal when a later delivery added back only an unrelated repo', async () => {
      const redelivered = mockGitHub(
        [delivery(1, 'removed', 500, 30, REPOS), delivery(2, 'added', 200, 20, REPOS)],
        { 1: repoChange('removed', [42]), 2: repoChange('added', [77]) },
      );
      expect(await recoverMissedDeliveries(NOW)).toBe(1);
      expect(redelivered).toEqual([1]);
    });

    it('still replays a removal when only some of its repos were added back', async () => {
      const redelivered = mockGitHub(
        [delivery(1, 'removed', 500, 30, REPOS), delivery(2, 'added', 200, 20, REPOS)],
        { 1: repoChange('removed', [42, 43]), 2: repoChange('added', [42]) },
      );
      expect(await recoverMissedDeliveries(NOW)).toBe(1);
      expect(redelivered).toEqual([1]);
    });

    it('still replays a removal when the repo was added back to a different installation', async () => {
      const redelivered = mockGitHub(
        [delivery(1, 'removed', 500, 30, REPOS), delivery(2, 'added', 200, 20, REPOS)],
        { 1: repoChange('removed', [42], 100), 2: repoChange('added', [42], 200) },
      );
      expect(await recoverMissedDeliveries(NOW)).toBe(1);
      expect(redelivered).toEqual([1]);
    });

    it('still replays a removal when the add happened before it', async () => {
      const redelivered = mockGitHub(
        [delivery(2, 'added', 200, 30, REPOS), delivery(1, 'removed', 500, 20, REPOS)],
        { 1: repoChange('removed', [42]), 2: repoChange('added', [42]) },
      );
      expect(await recoverMissedDeliveries(NOW)).toBe(1);
      expect(redelivered).toEqual([1]);
    });

    it('dates a removal by its first attempt, not by a later failed redelivery', async () => {
      // "removed" first sent 30 min ago and redelivered (failing again) 5 min ago; "added" at
      // 20 min succeeded, so the removal is still the stale one.
      const redelivered = mockGitHub(
        [
          delivery(5, 'removed', 500, 5, REPOS),
          delivery(2, 'added', 200, 20, REPOS),
          delivery(1, 'removed', 500, 30, REPOS),
        ],
        { 5: repoChange('removed', [42]), 2: repoChange('added', [42]) },
      );
      expect(await recoverMissedDeliveries(NOW)).toBe(0);
      expect(redelivered).toEqual([]);
    });

    it('replays the removal when a payload cannot be read, so the deletion still happens', async () => {
      const redelivered = mockGitHub(
        [delivery(1, 'removed', 500, 30, REPOS), delivery(2, 'added', 200, 20, REPOS)],
        { 1: repoChange('removed', [42]) },
      );
      nock(API).get('/app/hook/deliveries/2').reply(500, { message: 'boom' });
      expect(await recoverMissedDeliveries(NOW)).toBe(1);
      expect(redelivered).toEqual([1]);
    });

    it('always replays a failed installation deletion, even after a later successful created', async () => {
      // A reinstall has a new installation id, so the old one's data must still be deleted.
      // No payload is mocked: installation events never need one (an unmocked call would fail).
      const redelivered = mockGitHub([
        delivery(1, 'uninstall', 500, 30, 'installation'),
        delivery(2, 'reinstall', 200, 20, 'installation'),
      ]);
      expect(await recoverMissedDeliveries(NOW)).toBe(1);
      expect(redelivered).toEqual([1]);
    });

    it('reads no payloads when no repo change failed', async () => {
      // pull_request failures alone cost only the listing: no per-delivery request is made.
      const redelivered = mockGitHub([
        delivery(1, 'pr', 502, 10),
        delivery(2, 'added', 200, 20, REPOS),
      ]);
      const read = [];
      nock(API)
        .get(/^\/app\/hook\/deliveries\/\d+$/)
        .optionally()
        .reply(200, (uri) => (read.push(uri), { request: { payload: {} } }));
      expect(await recoverMissedDeliveries(NOW)).toBe(1);
      expect(redelivered).toEqual([1]);
      expect(read).toEqual([]);
    });
  });

  it('never throws when GitHub is unreachable or rejects the App credentials', async () => {
    nock(API).get('/app/hook/deliveries').query(true).reply(401, { message: 'Bad credentials' });
    await expect(recoverMissedDeliveries(NOW)).resolves.toBe(0);
  });

  it('keeps going when one redelivery request fails', async () => {
    nock(API)
      .get('/app/hook/deliveries')
      .query(true)
      .reply(200, [delivery(1, 'a', 502, 5), delivery(2, 'b', 502, 6)]);
    nock(API).post('/app/hook/deliveries/1/attempts').reply(500, {});
    nock(API).post('/app/hook/deliveries/2/attempts').reply(202, {});
    expect(await recoverMissedDeliveries(NOW)).toBe(1);
  });
});
