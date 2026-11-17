import { expect, request as pwRequest, test } from '@playwright/test';
import { BASE_URL } from '../playwright.config.mjs';

test('sign out returns to the landing page and the old cookie is dead', async ({
  page,
  context,
}) => {
  await page.goto('/');
  const me = await (await page.request.get('/api/me')).json();
  expect(me.data.user, 'saved session is not signed in').not.toBeNull();

  const cookies = await context.cookies();
  const session = cookies.find((c) => /session$/.test(c.name));
  expect(session, 'session cookie present').toBeTruthy();
  expect(session.httpOnly).toBe(true);
  expect(session.secure).toBe(true);
  expect(session.sameSite).toBe('Lax');
  const header = `${session.name}=${session.value}`; // kept in memory only, never printed

  await page.getByRole('button', { name: new RegExp(me.data.user.login, 'i') }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /catch the real bugs/i })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page).toHaveURL(/\/$/);
  expect(
    (await (await page.request.get('/api/me')).json()).data.user,
    'browser is logged out',
  ).toBeNull();

  // Replay the old cookie from a fresh client: the server must treat it as logged out.
  const replay = await pwRequest.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { Cookie: header },
  });
  const body = await (await replay.get('/api/me')).json();
  expect(body.data.user).toBeNull();
  expect(body.data.repoCount).toBe(0);
  const reviews = await (await replay.get('/api/reviews?limit=50')).json();
  for (const r of reviews.data) expect(r.demo).toBe(true);
  await replay.dispose();
});
