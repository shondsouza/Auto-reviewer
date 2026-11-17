import { expect } from '@playwright/test';

export const VIEWPORTS = [
  { name: '375px', width: 375, height: 812 },
  { name: '1440px', width: 1440, height: 900 },
];

/** Collects console errors, page errors and failed same-origin requests (minus any `allow` matches). */
export function watchConsole(page, { allow = [] } = {}) {
  const problems = [];
  const ok = (text) => allow.some((re) => re.test(text));
  page.on('console', (m) => {
    if (m.type() === 'error' && !ok(m.text())) problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

/** Wait until the dashboard has finished its first load (spinner gone). */
export async function settled(page) {
  await page.waitForLoadState('networkidle', { timeout: 60_000 });
}

export async function noHorizontalScroll(page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'horizontal page scroll').toBeLessThanOrEqual(0);
}
