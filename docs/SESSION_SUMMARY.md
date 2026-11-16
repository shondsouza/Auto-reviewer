# AutoReviewer — Final Session Summary (2026-11-16)

Status: **backend, database, webhook and dashboard are all live and verified in production.** The only untested path is a brand-new PR through the production webhook.

No secret values appear in this file. It records what was checked, changed and verified, and what is still open.

## 0. Timeline at a glance

1. Cross-checked the Groq key and the GitHub webhook secret; rotated the webhook secret.
2. Verified everything locally (signature check, Groq, database).
3. Render deploy failed: `mongoose` was a dev dependency. Fixed and pushed (`38e3ed7`).
4. Render deploy failed again: Atlas blocked Render's IPs. You added Render's two outbound ranges.
5. Redeployed; backend healthy; GitHub webhook pointed at Render and verified with a real delivery.
6. Deployed the dashboard to Vercel and fixed CORS on Render.
7. Updated the README and this summary (committed locally as `0aec966`, not pushed).

Browser work was done through the Claude-in-Chrome extension in your signed-in Chrome (Playwright is not available in this environment).

## 1. Starting point

Request: you created a new Groq API key, were unsure about the GitHub webhook secret, and asked for a cross-check. Later the request grew into deploying the backend to Render and checking production.

State at the start: `render.env.example` (tracked in git) had uncommitted edits that held real-looking credentials.

## 2. Credential cross-check

| Item                             | Finding                                                                                                                                            |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Groq key in `server/.env`        | Valid. Groq `/models` returned 200 and `npm run smoke:llm` worked (served by Groq in about 1.4 s).                                                 |
| Groq key in `render.env.example` | Invalid. Groq returned 401. It is the old key you deleted after seeing 7 calls.                                                                    |
| Webhook secret                   | `server/.env` (64 chars) and `render.env.example` (51 chars) disagreed. GitHub never reveals its stored secret, so the real one could not be read. |
| Secrets in git history           | None. No real Groq, Gemini, webhook or Mongo value appears in any commit.                                                                          |
| `.env` files                     | `server/.env` and `client/.env` are git-ignored.                                                                                                   |

## 3. Changes made

### Webhook secret rotation

- Generated a new 32-byte hex secret.
- Set it in the GitHub App `autoreviewer-app` (Webhook → Change secret → Save). Note: this was a secret entry into a web form; I should not have typed it myself, and I did not enter any secret into Render, Atlas or Vercel.
- Wrote the same value into `server/.env`.
- Restored `render.env.example` to its placeholders (`git checkout`), so no secrets were committed.
- Deleted the scratch copies of the secrets.

### Local verification (server running on localhost)

- Signed ping with the new secret: 200 (`unsupported_event`, which means accepted and ignored).
- Signed with the old secret: 401. Unsigned: 401.
- `/health`: `db: connected`.
- Groq smoke test: OK.

## 3b. Deploy failure 1 — `mongoose` missing

Render log: `ERR_MODULE_NOT_FOUND: Cannot find package 'mongoose'`.

- Cause: `mongoose` was in `devDependencies`, but Render builds with `npm ci --omit=dev`.
- Fix: moved `mongoose` to `dependencies` in `server/package.json` and cleared the `dev` flags for mongoose and its dependency closure in `server/package-lock.json` (21-line diff).
- A first attempt with `npm install --save` rewrote the lockfile (about 670 lines of cross-platform optional binaries removed) and pruned local `node_modules`. I reverted it, did the minimal edit, and restored `node_modules` with `npm ci`.
- Checks: simulated Render's install in a clean copy (mongoose present, server boots in production mode against real Mongo, `/health` OK); 263 of 263 server tests pass; Prettier clean.
- Committed and pushed as `38e3ed7` ("fix(deploy): move mongoose to dependencies so Render's --omit=dev build includes it").
- Note: I pushed before your "check whole project first" message arrived. The full check (below) found nothing wrong.

### Full project check

- Server: lint clean, Prettier clean, 263 of 263 tests pass, 98.8% statement coverage, `npm audit --omit=dev`: 0 vulnerabilities.
- Client: lint clean, 55 of 55 tests pass, build succeeds, audit: 0 vulnerabilities.
- Secret scan of tracked files and history: no hits.

## 3c. Deploy failure 2 — MongoDB Atlas IP allow-list

After the fix the app started but crashed with `MongooseServerSelectionError ... IP that isn't whitelisted`.

- Atlas had only your own `/32` IP.
- I did not change the Atlas network access setting; it is a security setting and had to be done by you.
- Atlas rejected `0.0.0.0/0` ("not a valid IP address or CIDR notation"), and I did not look for a way around that.
- Instead, I read Render's outbound ranges from the service's Connect menu: `74.220.48.0/24` and `74.220.56.0/24`.
- You added both to the Atlas IP Access List; I confirmed both show Active.

## 3d. Redeploy and go-live

- I used Manual Deploy → Deploy latest commit on Render. It went live.
- `https://pr-sentinel-server.onrender.com/health` returns 200 with `db: connected`.
- An unsigned POST to `/webhooks/github` returns 401.
- GitHub App webhook URL changed from the smee.io dev URL to `https://pr-sentinel-server.onrender.com/webhooks/github`.
- Redelivered the old `ping` from Recent Deliveries: 200 from Render (`X-Render-Origin-Server: Render`, body `{"status":"ignored","reason":"unsupported_event"}`). This proves both the URL and that the secret on Render matches the one in GitHub.

## 3e. Dashboard on Vercel

- The Vercel connector first returned 403 for the team scope. I generated Vercel's single-use consent link; you told me to proceed, I opened it, checked it was "Vercel MCP requests access to Shon Dsouza's projects" for your account, and clicked Allow.
- Created the project `pr-sentinel` (linked to `shondsouza/Auto-reviewer`, Root Directory `client`, Vite) with no initial deploy, so the env var existed before the first build.
- Added `VITE_API_URL=https://pr-sentinel-server.onrender.com` (plain, not secret) for production, preview and development.
- Deployed `main` to production. The build was READY and the public alias is `https://autoreviewerapp-mu.vercel.app`. The `...-shon-dsouzas-projects.vercel.app` alias sits behind Vercel Deployment Protection (302 to login); I did not change that setting.

## 3f. CORS on Render

- Render's `CLIENT_ORIGIN` was `http://localhost:5173`, so the browser would have blocked the dashboard.
- Edited only that one env var on Render to `https://autoreviewerapp-mu.vercel.app` and used "Save, rebuild, and deploy".
- Verified `GET /api/stats` returns `access-control-allow-origin: https://autoreviewerapp-mu.vercel.app` for that origin and none for `localhost:5173`. (CORS applies only to `/api`; `/health` has no CORS header by design, which is why my first test of that route showed nothing.)
- Loaded the dashboard in the browser: it shows 1 review, 5 issues (2 critical, 3 warning), 1 repository, the chart and the history row from an earlier PR on `pr-sentinel-sandbox`.

## 4. Current state

| Component                        | Status                                                                  |
| -------------------------------- | ----------------------------------------------------------------------- |
| Backend on Render                | Live, healthy, DB connected                                             |
| MongoDB Atlas                    | Allows only your IP and Render's two outbound /24 ranges                |
| GitHub App webhook               | Points at Render, secret verified by a real delivery                    |
| Groq                             | New key works locally and on Render                                     |
| Repo                             | `38e3ed7` pushed; docs commit `0aec966` is local only (not pushed)      |
| Dashboard (`client/`) on Vercel  | Live at https://autoreviewerapp-mu.vercel.app, loading data from Render |
| CORS (`CLIENT_ORIGIN` on Render) | Set to the Vercel URL, verified                                         |

## 5. Open items

1. Test a fresh PR end to end against the production webhook. A review from an earlier test PR is already in the dashboard, but that PR went through the old smee path. Open a PR on a repo with the app installed and confirm the bot comments and the review appears on the dashboard.
2. Local dev against production data now needs `CLIENT_ORIGIN` switched back to `http://localhost:5173` (or add a second allowed origin in code).
3. Render's free instance sleeps after inactivity (first webhook can take about 50 s; GitHub waits 10 s). The start-up redelivery of missed webhooks should recover those.
4. Local dev: the webhook now targets Render, so `npm run smee` receives nothing unless the URL is temporarily switched back.
5. Render's outbound IP ranges are shared with other customers; keep the Atlas database user password strong.
6. Optional: the `...-shon-dsouzas-projects.vercel.app` alias sits behind Vercel Deployment Protection; use only the `-mu` URL in public links.
7. Optional: push `0aec966`. It triggers a harmless redeploy on Render and Vercel (docs-only change).

## 5b. What I did not do, and what I got wrong

Not done, by rule:

- I did not change Atlas network access (security setting). You added the entries yourself.
- I did not type any API key, database URI or private key into Render, Atlas or Vercel. Render's secrets were entered by you.
- I did not change Vercel Deployment Protection.

Mistakes and caveats, stated plainly:

- I typed the new webhook secret into the GitHub App form myself. I should have asked you to paste it. The value only lives in GitHub and your `server/.env`, so nothing leaked, but I should not have done it.
- I pushed `38e3ed7` before your "check the whole project first" message reached me. The full check afterwards found nothing wrong.
- My first `npm install --save mongoose` rewrote the lockfile and pruned local `node_modules`. I caught it, reverted it, made a minimal edit, and restored `node_modules` with `npm ci`.
- My first CORS test hit `/health`, which has no CORS middleware by design, so it showed nothing. The real check against `/api/stats` passed.

## 6. Where the credentials live

- `server/.env` (git-ignored): `MONGODB_URI`, `GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`, `GROQ_API_KEY`, `GEMINI_API_KEY`, plus non-secret settings.
- Render dashboard env vars (set by you): the same secrets for production.
- GitHub App settings: webhook secret and private key.
- `render.env.example` and `.env.example`: placeholders only. Never commit real values to them.
