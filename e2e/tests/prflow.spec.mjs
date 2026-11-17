import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('the normal PR review appears on the dashboard', async ({ page }) => {
  const prs = JSON.parse(readFileSync(new URL('../.auth/prs.json', import.meta.url), 'utf8'));
  const n = prs.prs.normal.number;
  expect(prs.results.normalReviewed, 'no bot review reached the PR').toBe(true);

  const list = await (await page.request.get(`/api/reviews?repo=${prs.repo}&limit=50`)).json();
  const mine = list.data.find((r) => r.prNumber === n);
  expect(mine, `PR #${n} not in /api/reviews`).toBeTruthy();
  expect(mine.status).toBe('completed');
  // The draft and skip PRs must not have produced a dashboard review either.
  for (const k of ['draft', 'skip']) {
    expect(
      list.data.find((r) => r.prNumber === prs.prs[k].number),
      `${k} PR was reviewed`,
    ).toBeUndefined();
  }

  await page.goto(`/reviews/${mine.id}`);
  await expect(
    page.getByText(prs.prs.normal.title.slice(0, 20), { exact: false }).first(),
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(`#${n}`, { exact: false }).first()).toBeVisible();
});
