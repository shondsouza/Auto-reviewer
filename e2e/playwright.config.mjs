import { defineConfig } from '@playwright/test';

/** Dashboard under test. Set E2E_BASE_URL to point at another deployment. */
export const BASE_URL = (
  process.env.E2E_BASE_URL ?? 'https://autoreviewerapp-mu.vercel.app'
).replace(/\/$/, '');
/** Browser binary: Brave by default (override with E2E_BROWSER). */
export const BROWSER = process.env.E2E_BROWSER ?? '/usr/bin/brave-browser-stable';
export const AUTH_FILE = new URL('./.auth/user.json', import.meta.url).pathname;

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  reporter: [['list'], ['json', { outputFile: './test-results/results.json' }]],
  // One request stream at a time keeps us far below the API's 300 requests per 15 minutes.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 90_000, // the free Render instance can take ~30 s to wake
  use: {
    baseURL: BASE_URL,
    launchOptions: { executablePath: BROWSER },
    trace: 'off',
    screenshot: 'off',
  },
  projects: [
    { name: 'logged-out', testMatch: /(anon|landing)\.spec\.mjs/ },
    {
      name: 'logged-in',
      testMatch: /member\.spec\.mjs/,
      use: { storageState: AUTH_FILE },
    },
    // Signing out destroys the saved session, so this runs last.
    {
      name: 'sign-out',
      testMatch: /signout\.spec\.mjs/,
      use: { storageState: AUTH_FILE },
      dependencies: ['logged-in'],
    },
    { name: 'pr-flow', testMatch: /prflow\.spec\.mjs/ },
  ],
});
