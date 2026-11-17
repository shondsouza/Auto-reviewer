// One-time setup: attaches to the Brave you already have open, goes to the dashboard in a NEW TAB,
// and waits for you to be signed in (click "Sign in with GitHub" yourself; password and 2FA stay
// yours). This script never reads or types credentials.
//
// Brave must allow remote debugging: open brave://inspect/#remote-debugging and tick "Allow remote
// debugging for this browser instance". Untick it again afterwards.
//
// Only the dashboard's own cookies are saved to e2e/.auth/user.json: your other sites' cookies
// (GitHub included) are filtered out. Treat that file as a secret: never commit or share it.
import { chromium } from '@playwright/test';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { AUTH_FILE, BASE_URL } from './playwright.config.mjs';

const PROFILE_DIR =
  process.env.E2E_BRAVE_DIR ?? join(homedir(), '.config/BraveSoftware/Brave-Browser');
const [port, path] = readFileSync(join(PROFILE_DIR, 'DevToolsActivePort'), 'utf8')
  .trim()
  .split('\n');
const host = new URL(BASE_URL).hostname;

mkdirSync(new URL('./.auth/', import.meta.url), { recursive: true });
const browser = await chromium.connectOverCDP(`ws://127.0.0.1:${port}${path}`);
const context = browser.contexts()[0];
const page = await context.newPage();
await page.goto(BASE_URL);
console.log(
  'Dashboard opened in a new Brave tab. Sign in with GitHub there. Waiting up to 5 minutes…',
);

let login = null;
const deadline = Date.now() + 5 * 60_000;
while (!login && Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 1000));
  try {
    if (new URL(page.url()).hostname !== host) continue; // on github.com
    login = await page.evaluate(() =>
      fetch('/api/me')
        .then((r) => r.json())
        .then((b) => b.data?.user?.login ?? null),
    );
  } catch {
    /* navigating */
  }
}
if (!login) {
  console.error('Not signed in within 5 minutes; nothing saved.');
  await page.close().catch(() => {});
  process.exit(1);
}

const full = await context.storageState();
const state = {
  cookies: full.cookies.filter((c) => c.domain.replace(/^\./, '') === host),
  origins: full.origins.filter((o) => new URL(o.origin).hostname === host),
};
writeFileSync(AUTH_FILE, JSON.stringify(state));
chmodSync(AUTH_FILE, 0o600);
await page.close().catch(() => {});
console.log(
  `Signed in as ${login}. Saved ${state.cookies.length} dashboard cookie(s) to e2e/.auth/user.json (secret).`,
);
await browser.close().catch(() => {}); // detaches; your Brave stays open
process.exit(0);
