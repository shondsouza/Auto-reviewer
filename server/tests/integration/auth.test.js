import express from 'express';
import nock from 'nock';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SESSION_COOKIE, STATE_COOKIE } from '../../src/auth/cookies.js';
import { hashSessionId } from '../../src/auth/crypto.js';
import { createApp } from '../../src/app.js';
import { createAuthRouter } from '../../src/routes/auth.js';
import { addAdmin } from '../../src/store/index.js';
import { Session } from '../../src/store/sessionModel.js';
import { loginAs } from '../helpers/auth.js';
import { startTestDb } from '../helpers/mongo.js';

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

/** Set-Cookie header lines of a response. */
const setCookies = (res) => res.headers['set-cookie'] ?? [];
const cookieNamed = (res, name) => setCookies(res).find((c) => c.startsWith(`${name}=`));
const valueOf = (line) => line.split(';')[0].split('=').slice(1).join('=');

/** Step 1 of the flow: hit /auth/login and return what GitHub would see plus the state cookie. */
async function startLogin(returnTo) {
  const res = await request(app)
    .get('/auth/login')
    .query(returnTo === undefined ? {} : { returnTo });
  const url = new URL(res.headers.location);
  return {
    res,
    url,
    state: url.searchParams.get('state'),
    stateCookie: `${STATE_COOKIE}=${valueOf(cookieNamed(res, STATE_COOKIE))}`,
  };
}

const mockGithubLogin = ({ userId = 42, login = 'octocat', expiresIn = 28800 } = {}) => {
  nock('https://github.com')
    .post(
      '/login/oauth/access_token',
      (b) => b.code === 'good-code' && b.client_id === 'test-client-id',
    )
    .reply(200, { access_token: 'gho_test_token', expires_in: expiresIn, token_type: 'bearer' });
  nock('https://api.github.com')
    .get('/user')
    .matchHeader('authorization', 'Bearer gho_test_token')
    .reply(200, { id: userId, login, avatar_url: 'https://avatars.githubusercontent.com/u/42' });
};

describe('GET /auth/login', () => {
  it("sends the browser to GitHub's consent screen with a random state and our callback", async () => {
    const { res, url, state } = await startLogin();
    expect(res.status).toBe(302);
    expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe('test-client-id');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:5173/auth/callback');
    expect(state).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(url.searchParams.has('scope')).toBe(false); // no scopes requested
  });

  it('uses a new state every time', async () => {
    expect((await startLogin()).state).not.toBe((await startLogin()).state);
  });

  it('keeps the state in an HttpOnly, SameSite=Lax cookie that is only sent to /auth', async () => {
    const line = cookieNamed((await startLogin()).res, STATE_COOKIE);
    expect(line).toMatch(/HttpOnly/i);
    expect(line).toMatch(/SameSite=Lax/i);
    expect(line).toMatch(/Path=\/auth/);
    expect(line).toMatch(/Max-Age=600/);
  });

  it('never sends the return path to GitHub', async () => {
    const { url } = await startLogin('/reviews/abc');
    expect(url.toString()).not.toContain('reviews');
  });
});

describe('GET /auth/callback', () => {
  it('signs the user in: sets a session cookie and returns them to where they were', async () => {
    const { state, stateCookie } = await startLogin('/reviews/abc?x=1');
    mockGithubLogin();

    const res = await request(app)
      .get('/auth/callback')
      .query({ code: 'good-code', state })
      .set('Cookie', stateCookie);

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/reviews/abc?x=1');
    const line = cookieNamed(res, SESSION_COOKIE);
    expect(line).toMatch(/HttpOnly/i);
    expect(line).toMatch(/SameSite=Lax/i);
    expect(line).toMatch(/Path=\//);
    expect(line).toMatch(/Expires=/);
    // the one-time state cookie is cleared
    expect(cookieNamed(res, STATE_COOKIE)).toMatch(/Expires=Thu, 01 Jan 1970/);

    const me = await request(app)
      .get('/api/me')
      .set('Cookie', `${SESSION_COOKIE}=${valueOf(line)}`);
    expect(me.body.data.user).toEqual({
      id: 42,
      login: 'octocat',
      avatarUrl: 'https://avatars.githubusercontent.com/u/42',
    });
  });

  it('stores only a hash of the session id and an encrypted token', async () => {
    const { state, stateCookie } = await startLogin();
    mockGithubLogin();
    const res = await request(app)
      .get('/auth/callback')
      .query({ code: 'good-code', state })
      .set('Cookie', stateCookie);
    const id = valueOf(cookieNamed(res, SESSION_COOKIE));

    const stored = await Session.findById(hashSessionId(id)).lean();
    expect(stored).toBeTruthy();
    expect(await Session.findById(id).lean()).toBeNull(); // the raw id is not a key
    expect(JSON.stringify(stored)).not.toContain(id);
    expect(stored.token).not.toContain('gho_test_token');
  });

  it('never lasts longer than 8 hours, nor longer than the GitHub token', async () => {
    const { state, stateCookie } = await startLogin();
    mockGithubLogin({ expiresIn: 3600 });
    const res = await request(app)
      .get('/auth/callback')
      .query({ code: 'good-code', state })
      .set('Cookie', stateCookie);
    const stored = await Session.findById(
      hashSessionId(valueOf(cookieNamed(res, SESSION_COOKIE))),
    ).lean();
    const lifetimeMs = stored.expiresAt - Date.now();
    expect(lifetimeMs).toBeGreaterThan(3500 * 1000);
    expect(lifetimeMs).toBeLessThanOrEqual(3600 * 1000);
  });

  describe('login CSRF', () => {
    it('refuses a callback with no state cookie (a code planted by an attacker)', async () => {
      const res = await request(app)
        .get('/auth/callback')
        .query({ code: 'good-code', state: 'attacker-state' });
      expect(res.headers.location).toBe('/?login=failed');
      expect(cookieNamed(res, SESSION_COOKIE)).toBeUndefined();
      expect(await Session.countDocuments()).toBe(0);
    });

    it('refuses a state that does not match the cookie', async () => {
      const { stateCookie } = await startLogin();
      const res = await request(app)
        .get('/auth/callback')
        .query({ code: 'good-code', state: 'some-other-state' })
        .set('Cookie', stateCookie);
      expect(res.headers.location).toBe('/?login=failed');
      expect(await Session.countDocuments()).toBe(0);
    });

    it('refuses a forged or tampered state cookie', async () => {
      const { state, stateCookie } = await startLogin();
      const forged = stateCookie.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
      const res = await request(app)
        .get('/auth/callback')
        .query({ code: 'good-code', state })
        .set('Cookie', forged);
      expect(res.headers.location).toBe('/?login=failed');
      expect(await Session.countDocuments()).toBe(0);
    });

    it('refuses a missing state parameter', async () => {
      const { stateCookie } = await startLogin();
      const res = await request(app)
        .get('/auth/callback')
        .query({ code: 'good-code' })
        .set('Cookie', stateCookie);
      expect(res.headers.location).toBe('/?login=failed');
    });

    it('does not even contact GitHub when the state is wrong', async () => {
      const scope = nock('https://github.com')
        .post('/login/oauth/access_token')
        .reply(200, { access_token: 'x' });
      await request(app).get('/auth/callback').query({ code: 'good-code', state: 'nope' });
      expect(scope.isDone()).toBe(false);
    });
  });

  describe('open redirect', () => {
    it.each([
      '//evil.example',
      '/\\evil.example',
      'https://evil.example/phish',
      'javascript:alert(1)',
    ])('sends the user to "/" instead of %s', async (returnTo) => {
      const { state, stateCookie } = await startLogin(returnTo);
      mockGithubLogin();
      const res = await request(app)
        .get('/auth/callback')
        .query({ code: 'good-code', state })
        .set('Cookie', stateCookie);
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('/');
    });

    it('cannot be steered by editing the return path inside the cookie', async () => {
      const { state, stateCookie } = await startLogin('/reviews/abc');
      mockGithubLogin();
      const [name, value] = stateCookie.split('=');
      const [payload, sig] = [
        value.slice(0, value.lastIndexOf('.')),
        value.slice(value.lastIndexOf('.')),
      ];
      const evil = Buffer.from('https://evil.example').toString('base64url');
      const edited = `${name}=${payload.split('|')[0]}|${evil}${sig}`;
      const res = await request(app)
        .get('/auth/callback')
        .query({ code: 'good-code', state })
        .set('Cookie', edited);
      expect(res.headers.location).toBe('/?login=failed');
    });
  });

  it('treats "the user clicked cancel" as a cancelled login, with no session', async () => {
    const { state, stateCookie } = await startLogin();
    const res = await request(app)
      .get('/auth/callback')
      .query({ error: 'access_denied', state })
      .set('Cookie', stateCookie);
    expect(res.headers.location).toBe('/?login=cancelled');
    expect(await Session.countDocuments()).toBe(0);
  });

  it('fails cleanly, without a session, when GitHub rejects the code', async () => {
    const { state, stateCookie } = await startLogin();
    nock('https://github.com')
      .post('/login/oauth/access_token')
      .reply(200, { error: 'bad_verification_code' });
    const res = await request(app)
      .get('/auth/callback')
      .query({ code: 'used-code', state })
      .set('Cookie', stateCookie);
    expect(res.headers.location).toBe('/?login=failed');
    expect(cookieNamed(res, SESSION_COOKIE)).toBeUndefined();
    expect(await Session.countDocuments()).toBe(0);
  });

  it('fails cleanly when GitHub is unreachable', async () => {
    const { state, stateCookie } = await startLogin();
    nock('https://github.com').post('/login/oauth/access_token').replyWithError('boom');
    const res = await request(app)
      .get('/auth/callback')
      .query({ code: 'good-code', state })
      .set('Cookie', stateCookie);
    expect(res.headers.location).toBe('/?login=failed');
  });

  it('gives a second login a new session id (no session fixation)', async () => {
    const ids = [];
    for (let i = 0; i < 2; i++) {
      const { state, stateCookie } = await startLogin();
      mockGithubLogin();
      const res = await request(app)
        .get('/auth/callback')
        .query({ code: 'good-code', state })
        .set('Cookie', stateCookie);
      ids.push(valueOf(cookieNamed(res, SESSION_COOKIE)));
    }
    expect(ids[0]).not.toBe(ids[1]);
  });
});

describe('admin check at sign-in', () => {
  /** Sign in through the real callback, with GitHub answering /user/emails as given. */
  const signIn = async (emailsReply) => {
    const { state, stateCookie } = await startLogin('/');
    mockGithubLogin();
    const scope = nock('https://api.github.com').get('/user/emails');
    if (emailsReply instanceof Error) scope.replyWithError(emailsReply.message);
    else scope.reply(...emailsReply);
    const res = await request(app)
      .get('/auth/callback')
      .query({ code: 'good-code', state })
      .set('Cookie', stateCookie);
    expect(res.status).toBe(302);
    const cookie = `${SESSION_COOKIE}=${valueOf(cookieNamed(res, SESSION_COOKIE))}`;
    const me = await request(app).get('/api/me').set('Cookie', cookie);
    const stored = await Session.findOne().lean();
    return { me: me.body.data, stored };
  };

  beforeEach(async () => {
    await addAdmin('Owner@Example.com');
  });

  it('makes the user an admin when a verified GitHub email is on the list', async () => {
    const { me, stored } = await signIn([
      200,
      [
        { email: 'other@example.com', verified: true, primary: true },
        { email: 'OWNER@example.com', verified: true, primary: false },
      ],
    ]);
    expect(me.isAdmin).toBe(true);
    expect(me.user).not.toHaveProperty('isAdmin');
    expect(stored.adminEmail).toBe('owner@example.com');
    expect(JSON.stringify(stored)).not.toContain('other@example.com');
  });

  it('ignores an unverified email, even one on the list', async () => {
    const { me, stored } = await signIn([
      200,
      [{ email: 'owner@example.com', verified: false, primary: true }],
    ]);
    expect(me.isAdmin).toBe(false);
    expect(stored.adminEmail).toBeUndefined();
  });

  it('stores no email at all for someone who is not on the list', async () => {
    const { me, stored } = await signIn([
      200,
      [{ email: 'eve@example.com', verified: true, primary: true }],
    ]);
    expect(me.isAdmin).toBe(false);
    expect(JSON.stringify(stored)).not.toContain('eve@example.com');
  });

  it('still signs the user in, as a non-admin, when GitHub refuses the email list', async () => {
    const { me } = await signIn([403, { message: 'Resource not accessible by integration' }]);
    expect(me.user.login).toBe('octocat');
    expect(me.isAdmin).toBe(false);
  });

  it('still signs the user in when the email request fails outright', async () => {
    const { me } = await signIn(new Error('socket hang up'));
    expect(me.user.login).toBe('octocat');
    expect(me.isAdmin).toBe(false);
  });
});

describe('cookie flags in production', () => {
  it('adds Secure to both cookies when secureCookies is on', async () => {
    const prod = express().use(
      '/auth',
      createAuthRouter({ authEnabled: true, secureCookies: true }),
    );
    const login = await request(prod).get('/auth/login');
    expect(cookieNamed(login, STATE_COOKIE)).toMatch(/Secure/i);

    const state = new URL(login.headers.location).searchParams.get('state');
    nock('https://github.com')
      .post('/login/oauth/access_token')
      .reply(200, { access_token: 'gho_test_token', expires_in: 3600 });
    nock('https://api.github.com').get('/user').reply(200, { id: 7, login: 'octocat' });
    const cb = await request(prod)
      .get('/auth/callback')
      .query({ code: 'good-code', state })
      .set('Cookie', `${STATE_COOKIE}=${valueOf(cookieNamed(login, STATE_COOKIE))}`);
    const line = cookieNamed(cb, SESSION_COOKIE);
    expect(line).toMatch(/Secure/i);
    expect(line).toMatch(/HttpOnly/i);
    expect(line).toMatch(/SameSite=Lax/i);
    expect(line).not.toMatch(/Domain=/i);
  });
});

describe('signing in again', () => {
  it('ends the session the browser already had', async () => {
    const old = await loginAs({ repoIds: [1] });
    const { state, stateCookie } = await startLogin();
    mockGithubLogin();

    const res = await request(app)
      .get('/auth/callback')
      .query({ code: 'good-code', state })
      .set('Cookie', `${stateCookie}; ${old.cookie}`);

    expect(res.status).toBe(302);
    expect(await Session.countDocuments()).toBe(1);
    expect(await Session.findById(hashSessionId(old.sessionId)).lean()).toBeNull();
    expect((await request(app).get('/api/me').set('Cookie', old.cookie)).body.data.user).toBeNull();
  });
});

describe('caching', () => {
  it('marks every /api and /auth response as not storable', async () => {
    const { cookie } = await loginAs({ repoIds: [1] });
    const responses = await Promise.all([
      request(app).get('/api/me').set('Cookie', cookie),
      request(app).get('/api/reviews'),
      request(app).get('/api/stats'),
      request(app).get('/api/nope'),
      request(app).get('/auth/login'),
      request(app).post('/auth/logout'),
    ]);
    for (const res of responses) {
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers.vary).toMatch(/Cookie/i);
    }
  });
});

describe('POST /auth/logout', () => {
  it('deletes the session, so the cookie stops working immediately, even if it was copied', async () => {
    const { cookie } = await loginAs({ repoIds: [1] });
    expect((await request(app).get('/api/me').set('Cookie', cookie)).body.data.user).not.toBeNull();

    const res = await request(app).post('/auth/logout').set('Cookie', cookie);
    expect(res.status).toBe(204);
    expect(cookieNamed(res, SESSION_COOKIE)).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(await Session.countDocuments()).toBe(0);

    // replaying the old cookie gets nothing
    expect((await request(app).get('/api/me').set('Cookie', cookie)).body.data.user).toBeNull();
  });

  it('is POST only', async () => {
    expect((await request(app).get('/auth/logout')).status).toBe(404);
  });

  it('refuses a request that comes from another site', async () => {
    const { cookie } = await loginAs();
    const res = await request(app)
      .post('/auth/logout')
      .set('Cookie', cookie)
      .set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
    expect(await Session.countDocuments()).toBe(1); // still signed in
  });

  it('accepts the dashboard origin', async () => {
    const { cookie } = await loginAs();
    const res = await request(app)
      .post('/auth/logout')
      .set('Cookie', cookie)
      .set('Origin', 'http://localhost:5173');
    expect(res.status).toBe(204);
  });

  it('succeeds quietly for a visitor who is not signed in', async () => {
    expect((await request(app).post('/auth/logout')).status).toBe(204);
  });
});

describe('sessions are only trusted when valid', () => {
  it('treats expired sessions as logged out', async () => {
    const { cookie, sessionId } = await loginAs();
    await Session.updateOne(
      { _id: hashSessionId(sessionId) },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    expect((await request(app).get('/api/me').set('Cookie', cookie)).body.data.user).toBeNull();
  });

  it.each([
    ['a made-up id', `${SESSION_COOKIE}=${'A'.repeat(43)}`],
    ['a too-short value', `${SESSION_COOKIE}=abc`],
    ['an operator-injection attempt', `${SESSION_COOKIE}[$ne]=x`],
    ['garbage', `${SESSION_COOKIE}=%00%00`],
  ])('treats %s as logged out, without an error', async (_label, cookie) => {
    const res = await request(app).get('/api/me').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.user).toBeNull();
  });

  it('ignores a session cookie whose session was deleted (user signed out elsewhere)', async () => {
    const { cookie } = await loginAs();
    await Session.deleteMany({});
    expect((await request(app).get('/api/me').set('Cookie', cookie)).body.data.user).toBeNull();
  });
});

describe('when login is not configured', () => {
  it('answers 503 on /auth/* and serves demo data only', async () => {
    const off = createApp({ isDbConnected: () => true, authEnabled: false });
    expect((await request(off).get('/auth/login')).status).toBe(503);
    expect((await request(off).post('/auth/logout')).status).toBe(503);
    const me = await request(off).get('/api/me');
    expect(me.body.data).toMatchObject({ authEnabled: false, user: null });
  });
});

describe('GET /api/me', () => {
  it('says who is signed in and never exposes the token or the session id', async () => {
    const { cookie, sessionId } = await loginAs({ login: 'hubot', userId: 9, repoIds: [1] });
    const res = await request(app).get('/api/me').set('Cookie', cookie);
    expect(res.body.data).toMatchObject({ authEnabled: true, user: { login: 'hubot', id: 9 } });
    expect(JSON.stringify(res.body)).not.toMatch(/gho_|token|[A-Za-z0-9_-]{43}/);
    expect(JSON.stringify(res.body)).not.toContain(sessionId);
  });

  it('reports a logged-out visitor and the demo repositories', async () => {
    const withDemo = createApp({ isDbConnected: () => true, demoRepos: ['octocat/hello-world'] });
    const res = await request(withDemo).get('/api/me');
    expect(res.body.data).toEqual({
      authEnabled: true,
      user: null,
      repoCount: 0,
      accessTruncated: false,
      accessDegraded: false,
      demoRepos: ['octocat/hello-world'],
      isAdmin: false,
    });
  });
});
