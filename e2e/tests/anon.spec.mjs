import { expect, test } from '@playwright/test';
import { VIEWPORTS, noHorizontalScroll, settled, watchConsole } from './helpers.mjs';

const API = 'https://pr-sentinel-server.onrender.com';
const DEMO_REPOS = (process.env.E2E_DEMO_REPOS ?? 'shondsouza/pr-sentinel-sandbox').split(',');

test('API /health returns status ok', async ({ request }) => {
  const res = await request.get(`${API}/health`, { timeout: 80_000 });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.status).toBe('ok');
  expect(body.db).toBe('connected');
});

test('/demo shows the "Demo data" banner and only demo repositories', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByText('Demo data.', { exact: false }).first()).toBeVisible({
    timeout: 60_000,
  });
  await settled(page);
  const body = await (await page.request.get('/api/reviews?limit=50')).json();
  expect(body.data.length).toBeGreaterThan(0);
  for (const r of body.data) {
    expect(DEMO_REPOS, `repo ${r.repoFullName} is not a demo repository`).toContain(r.repoFullName);
    expect(r.demo).toBe(true);
  }
  const stats = await (await page.request.get('/api/stats')).json();
  for (const r of stats.data.repos) expect(DEMO_REPOS).toContain(r.repoFullName ?? r.name ?? r);
});

test('/privacy loads', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: /privacy/i }).first()).toBeVisible();
});

test('/admin shows the not-found page for a logged-out visitor', async ({ page }) => {
  await page.goto('/admin');
  await expect(page.getByText('Not found', { exact: false }).first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText('Installations')).toHaveCount(0);
});

test('HTML response headers', async ({ request }) => {
  const res = await request.get('/');
  const h = res.headers();
  expect(h['content-security-policy']).toContain("default-src 'self'");
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['x-frame-options']).toBe('DENY');
});

test('every /api and /auth response is no-store', async ({ request }) => {
  const urls = ['/api/me', '/api/stats', '/api/reviews?limit=1', '/api/admin/stats', '/api/nope'];
  for (const u of urls) {
    const res = await request.get(u);
    expect(res.headers()['cache-control'], u).toBe('no-store');
  }
  const login = await request.get('/auth/login', { maxRedirects: 0 });
  expect(login.status()).toBe(302);
  expect(login.headers()['cache-control']).toBe('no-store');
});

for (const vp of VIEWPORTS) {
  test.describe(`console and layout at ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    // "/admin" is a 404 for visitors by design; the browser logs that one failed request.
    const pages = [
      ['/', []],
      ['/demo', []],
      ['/privacy', []],
      ['/admin', [/Failed to load resource.*404/]],
      ['/no-such-page', []],
    ];
    for (const [path, allow] of pages) {
      test(`${path} has no console errors`, async ({ page }) => {
        const problems = watchConsole(page, { allow });
        await page.goto(path);
        await settled(page);
        await noHorizontalScroll(page);
        expect(problems).toEqual([]);
      });
    }

    test('a review detail page has no console errors', async ({ page }) => {
      const list = await (await page.request.get('/api/reviews?limit=1')).json();
      const problems = watchConsole(page);
      await page.goto(`/reviews/${list.data[0].id}`);
      await settled(page);
      await noHorizontalScroll(page);
      expect(problems).toEqual([]);
    });
  });
}
