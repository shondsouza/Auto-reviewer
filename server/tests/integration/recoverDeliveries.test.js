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

/** Serve the delivery log, and collect the ids that get redelivered. */
function mockGitHub(deliveries) {
  const redelivered = [];
  nock(API).get('/app/hook/deliveries').query(true).reply(200, deliveries);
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
