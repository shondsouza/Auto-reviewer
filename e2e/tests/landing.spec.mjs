import { expect, test } from '@playwright/test';
import { VIEWPORTS, noHorizontalScroll, settled, watchConsole } from './helpers.mjs';

const INSTALL = 'https://github.com/apps/autoreviewer-app/installations/new';

/** Scroll the whole page with the mouse wheel so lazy images load and sections fade in. */
async function scrollThrough(page) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 400) {
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(60);
  }
  await settled(page);
}

for (const vp of VIEWPORTS) {
  test.describe(`landing page at ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('loads with no console errors, no sideways scroll, and every image loaded', async ({
      page,
    }) => {
      const problems = watchConsole(page);
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Catch the real bugs');
      await scrollThrough(page);
      await noHorizontalScroll(page);
      const broken = await page.evaluate(() =>
        [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src),
      );
      expect(broken).toEqual([]);
      const revealed = await page.evaluate(() => [
        document.querySelectorAll('.reveal').length,
        document.querySelectorAll('.reveal.is-visible').length,
      ]);
      expect(revealed[1]).toBe(revealed[0]);
      expect(problems).toEqual([]);
    });

    test('Install buttons go to the GitHub App and the demo button opens /demo', async ({
      page,
    }) => {
      await page.goto('/');
      const installs = page.getByRole('link', { name: /install free/i });
      expect(await installs.count()).toBeGreaterThanOrEqual(3);
      for (const href of await installs.evaluateAll((els) => els.map((e) => e.href))) {
        expect(href).toBe(INSTALL);
      }
      await page.getByRole('link', { name: 'See live demo' }).first().click();
      await expect(page).toHaveURL(/\/demo$/);
      await expect(page.getByText('Demo data.', { exact: false }).first()).toBeVisible({
        timeout: 60_000,
      });
    });
  });
}

test('the mobile menu opens and closes with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Open menu' });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation', { name: 'Mobile' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Mobile' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeFocused();
});

test('a logged-out visitor opening /dashboard lands on the demo', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/demo$/, { timeout: 60_000 });
});
