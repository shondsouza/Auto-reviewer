import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { getAdminStats } from '../../src/services/admin.js';
import { addAdmin } from '../../src/store/index.js';
import { VisitLog } from '../../src/store/visitLogModel.js';
import { Visit } from '../../src/store/visitModel.js';
import { VisitSession } from '../../src/store/visitSessionModel.js';
import { loginAs } from '../helpers/auth.js';
import { startTestDb } from '../helpers/mongo.js';

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

let db;
let app;
beforeAll(async () => {
  db = await startTestDb();
  app = createApp({ isDbConnected: () => true });
});
afterAll(async () => {
  await db.stop();
});
beforeEach(async () => {
  await db.clear();
});

const visit = (body, { ua = CHROME, cookie, headers = {} } = {}) => {
  const req = request(app).post('/api/visit').set('User-Agent', ua).set(headers);
  if (cookie) req.set('Cookie', cookie);
  return req.send(body);
};

describe('POST /api/visit', () => {
  it('logs time, address, location, device, screen, timezone and language', async () => {
    const res = await visit(
      {
        path: '/demo',
        entry: true,
        referrer: 'https://news.ycombinator.com/item?id=1',
        timezone: 'Asia/Kolkata',
        screen: '390x844',
        language: 'en-IN',
      },
      {
        ua: IPHONE,
        headers: {
          'x-vercel-ip-country': 'IN',
          'x-vercel-ip-country-region': 'KA',
          'x-vercel-ip-city': 'Bengaluru',
        },
      },
    );
    expect(res.status).toBe(204);

    const [row] = await VisitLog.find().lean();
    expect(row).toMatchObject({
      path: '/demo',
      referrerHost: 'news.ycombinator.com',
      // Masked: the last part of the address is never stored.
      ip: expect.stringMatching(/(\.0|::)$/),
      country: 'IN',
      region: 'KA',
      city: 'Bengaluru',
      browser: 'Safari 17',
      os: 'iOS 17.5',
      device: 'Mobile',
      timezone: 'Asia/Kolkata',
      screen: '390x844',
      language: 'en-IN',
      login: null,
      visitorId: expect.stringMatching(/^[0-9a-f]{8}$/),
    });
    expect(row.at).toBeInstanceOf(Date);
  });

  it('counts but logs nothing about a visitor who sends Global Privacy Control or DNT', async () => {
    const eve = await loginAs({ userId: 7, login: 'eve' });
    for (const headers of [{ 'Sec-GPC': '1' }, { DNT: '1' }]) {
      const res = await visit(
        { path: '/demo', timezone: 'Asia/Kolkata', screen: '390x844', language: 'en-IN' },
        { cookie: eve.cookie, headers: { ...headers, 'x-vercel-ip-city': 'Bengaluru' } },
      );
      expect(res.status).toBe(204);
    }

    const rows = await VisitLog.find().lean();
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toMatchObject({ path: '/demo', ip: null, city: null, login: null });
      expect(row).toMatchObject({ browser: null, timezone: null, screen: null, language: null });
    }
    expect(await Visit.findOne({ kind: 'total' }).lean()).toMatchObject({ views: 2 });
  });

  it('counts views, unique visitors per day, pages and entry referrers', async () => {
    await visit({ path: '/', entry: true });
    await visit({ path: '/demo' });
    await visit({ path: '/', entry: true, referrer: 'https://google.com/' }, { ua: IPHONE });

    const { visitors, perDay } = await getAdminStats();
    expect(visitors.today).toEqual({ views: 3, visitors: 2 });
    expect(visitors.last7Days).toEqual({ views: 3, visitors: 2 });
    expect(perDay.at(-1)).toMatchObject({ views: 3, visitors: 2 });
    expect(visitors.topPages).toEqual([
      { path: '/', views: 2 },
      { path: '/demo', views: 1 },
    ]);
    expect(visitors.topReferrers).toEqual([
      { host: '(direct)', views: 1 },
      { host: 'google.com', views: 1 },
    ]);
    expect(visitors.recent).toHaveLength(3);
    expect(visitors.recent[0]).toMatchObject({ path: '/', device: 'Mobile' });
  });

  it('records the GitHub login of a signed-in visitor', async () => {
    const eve = await loginAs({ userId: 7, login: 'eve' });
    await visit({ path: '/dashboard' }, { cookie: eve.cookie });
    expect((await VisitLog.findOne().lean()).login).toBe('eve');
  });

  it('does not count admins or bots', async () => {
    await addAdmin('owner@example.com');
    const boss = await loginAs({ userId: 8, login: 'owner', adminEmail: 'owner@example.com' });
    expect((await visit({ path: '/' }, { cookie: boss.cookie })).status).toBe(204);
    expect((await visit({ path: '/' }, { ua: 'Googlebot/2.1' })).status).toBe(204);
    expect(await VisitLog.countDocuments()).toBe(0);
    expect(await Visit.countDocuments({ kind: { $ne: 'salt' } })).toBe(0);
  });

  it('stores review ids and unknown paths only as route names', async () => {
    await visit({ path: `/reviews/${'b'.repeat(24)}` });
    await visit({ path: '/anything/here' });
    const paths = (await VisitLog.find().lean()).map((r) => r.path).sort();
    expect(paths).toEqual(['(other)', '/reviews/:id']);
  });

  it('rejects a missing or malformed path', async () => {
    expect((await visit({})).status).toBe(400);
    expect((await visit({ path: 'no-slash' })).status).toBe(400);
    expect((await visit({ path: '/'.repeat(201) })).status).toBe(400);
    expect(await VisitLog.countDocuments()).toBe(0);
  });

  it('drops malformed details but still counts the visit', async () => {
    const res = await visit({
      path: '/',
      screen: '<script>',
      timezone: 'x; drop',
      language: 'not a language',
      entry: 'yes',
    });
    expect(res.status).toBe(204);
    const row = await VisitLog.findOne().lean();
    expect(row).toMatchObject({ path: '/', screen: null, timezone: null, language: null });
  });

  it('ignores a non-JSON body (so other sites cannot post a plain form)', async () => {
    const res = await request(app)
      .post('/api/visit')
      .set('User-Agent', CHROME)
      .set('Content-Type', 'text/plain')
      .send(JSON.stringify({ path: '/' }));
    expect(res.status).toBe(400);
    expect(await VisitLog.countDocuments()).toBe(0);
  });
});

describe('visits (one browser tab each)', () => {
  const VISIT = 'tab_0123456789abcdef';
  const ping = (body, { ua = CHROME, cookie } = {}) => {
    const req = request(app).post('/api/visit/ping').set('User-Agent', ua);
    if (cookie) req.set('Cookie', cookie);
    return req.send(body);
  };

  it('records how they arrived, the pages in order, and the person once', async () => {
    await visit(
      {
        path: '/',
        entry: true,
        visit: VISIT,
        referrer: 'https://www.google.com/',
        utm: { source: 'linkedin', campaign: 'launch', medium: '' },
        timezone: 'Asia/Kolkata',
      },
      { headers: { 'x-vercel-ip-country': 'IN', 'x-vercel-ip-city': 'Mumbai' } },
    );
    await visit({ path: '/demo', visit: VISIT });
    await visit({ path: `/reviews/${'a'.repeat(24)}`, visit: VISIT });

    const [s] = await VisitSession.find().lean();
    expect(s).toMatchObject({
      _id: VISIT,
      source: 'Search',
      sourceName: 'Google',
      referrerHost: 'google.com',
      utm: { source: 'linkedin', campaign: 'launch' },
      views: 3,
      pages: ['/', '/demo', '/reviews/:id'],
      entryPath: '/',
      lastPath: '/reviews/:id',
      country: 'IN',
      city: 'Mumbai',
      browser: 'Chrome 131',
      timezone: 'Asia/Kolkata',
      ip: expect.stringMatching(/(\.0|::)$/),
    });
  });

  it('adds visible time from check-ins, never shrinking it, and shows who is online', async () => {
    await visit({ path: '/', entry: true, visit: VISIT });
    expect((await ping({ visit: VISIT, activeMs: 90_000 })).status).toBe(204);
    expect((await ping({ visit: VISIT, activeMs: 30_000 })).status).toBe(204); // late, older
    expect((await VisitSession.findById(VISIT).lean()).activeMs).toBe(90_000);

    const { visitors } = await getAdminStats();
    expect(visitors.online.map((o) => o.id)).toEqual([VISIT]);
    expect(visitors.sessions[0]).toMatchObject({ id: VISIT, activeMs: 90_000, source: 'Direct' });
    expect(visitors.last7DaysVisits).toMatchObject({
      visits: 1,
      avgActiveMs: 90_000,
      avgViews: 1,
      bounceRate: 100,
      bySource: [{ label: 'Direct', visits: 1 }],
    });
  });

  it('rejects a malformed check-in and ignores one for an unknown visit', async () => {
    expect((await ping({ visit: 'short', activeMs: 1 })).status).toBe(400);
    expect((await ping({ visit: VISIT, activeMs: -1 })).status).toBe(400);
    expect((await ping({ visit: VISIT, activeMs: 1000 })).status).toBe(204);
    expect(await VisitSession.countDocuments()).toBe(0);
  });

  it('keeps no visit for opted-out visitors, admins or bots', async () => {
    await addAdmin('owner@example.com');
    const boss = await loginAs({ userId: 1, login: 'boss', adminEmail: 'owner@example.com' });
    await visit({ path: '/', visit: VISIT }, { headers: { 'Sec-GPC': '1' } });
    await visit({ path: '/', visit: 'tab_admin_0123456789' }, { cookie: boss.cookie });
    await visit({ path: '/', visit: 'tab_bot_0123456789ab' }, { ua: 'Googlebot/2.1' });
    expect(await VisitSession.countDocuments()).toBe(0);
  });

  it('still counts a view whose visit id is malformed', async () => {
    expect((await visit({ path: '/', visit: 'bad id!' })).status).toBe(204);
    expect(await VisitLog.countDocuments()).toBe(1);
    expect(await VisitSession.countDocuments()).toBe(0);
  });
});
