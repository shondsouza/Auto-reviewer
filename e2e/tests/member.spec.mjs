import { expect, test } from '@playwright/test';
import { VIEWPORTS, settled, watchConsole } from './helpers.mjs';

const OWNER = (process.env.E2E_OWNER ?? 'shondsouza').toLowerCase();

test('signed in: my avatar and login show', async ({ page }) => {
  await page.goto('/');
  const me = await (await page.request.get('/api/me')).json();
  expect(me.data.user, 'saved session is not signed in (run npm run login again)').not.toBeNull();
  const button = page.getByRole('button', { name: new RegExp(me.data.user.login, 'i') });
  await expect(button).toBeVisible({ timeout: 60_000 });
  await expect(button.locator('img')).toBeVisible();
  expect(me.data.user.avatarUrl).toMatch(/^https:\/\/avatars\.githubusercontent\.com\//);
  await expect(page.getByText('Demo data.', { exact: false })).toHaveCount(0);
  // "/" is the landing page for visitors only; a signed-in user is sent to the dashboard.
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('signed in: only repositories I can access appear', async ({ page }) => {
  await page.goto('/');
  await settled(page);
  const me = await (await page.request.get('/api/me')).json();
  expect(me.data.repoCount).toBeGreaterThan(0);
  const reviews = await (await page.request.get('/api/reviews?limit=50')).json();
  expect(reviews.data.length).toBeGreaterThan(0);
  for (const r of reviews.data) {
    const owner = r.repoFullName.split('/')[0].toLowerCase();
    expect(owner, `unexpected repository ${r.repoFullName}`).toBe(OWNER);
    expect(r.demo, 'my own repository must not be labelled demo').toBe(false);
  }
});

for (const vp of VIEWPORTS) {
  test(`/admin loads for me at ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const problems = watchConsole(page);
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Installations').first()).toBeVisible();
    await settled(page);
    expect(problems).toEqual([]);
  });
}

test('/api/admin/stats is aggregate-only (no repository names or comment text)', async ({
  page,
}) => {
  await page.goto('/');
  const res = await page.request.get('/api/admin/stats');
  expect(res.status()).toBe(200);
  const text = JSON.stringify(await res.json());
  expect(text).not.toMatch(/repoFullName|\/pr-sentinel|message|suggestion/);
});
