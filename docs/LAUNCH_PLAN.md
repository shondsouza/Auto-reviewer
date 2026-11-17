# AutoReviewer — Launch plan (safe for 10–30 beta users)

Status: **Phases B to F built locally (C to F on branch `launch-phase-c`). Nothing pushed.** Phases G and H are not started.

Goal: today the dashboard shows every stored review to anyone. Before outside users install the App, a user must only ever see reviews for repositories they can access on GitHub, their data must be deletable, and one user must not be able to exhaust the free LLM quota for everyone.

Hard rules carried over: $0 cost, no secrets typed or committed by Claude, no production settings changed by Claude, tests for everything, no push until told.

## Contents

1. [Decisions I need from you](#1-decisions-i-need-from-you)
2. [What changes, in one picture](#2-what-changes-in-one-picture)
3. [Phase B — Login and per-user data](#3-phase-b--login-and-per-user-data)
4. [Phase C — Privacy and data handling](#4-phase-c--privacy-and-data-handling)
5. [Phase D — Abuse and quota protection](#5-phase-d--abuse-and-quota-protection)
6. [Phase E — Feedback and metrics](#6-phase-e--feedback-and-metrics)
7. [Phase F — Reliability and monitoring](#7-phase-f--reliability-and-monitoring)
8. [Phase G — Beta onboarding](#8-phase-g--beta-onboarding)
9. [Phase H — Final check](#9-phase-h--final-check)
10. [Schema changes](#10-schema-changes)
11. [New and changed endpoints](#11-new-and-changed-endpoints)
12. [New environment variables](#12-new-environment-variables)
13. [Risks](#13-risks)
14. [Manual steps you will need to do](#14-manual-steps-you-will-need-to-do)
15. [Rollout order](#15-rollout-order)
16. [Launch checklist](#16-launch-checklist-in-this-order)

## 1. Decisions I need from you

These four change what gets built. Everything else in the plan follows the brief.

**D1. Isolation must be per repository, not per installation.** The brief says to filter by the installations a user can access. That is not enough: when an organisation installs the App, a member can "access" the installation but may not have access to every private repository in it. Filtering by installation alone would show them reviews of repositories they cannot open on GitHub. I plan to filter by **repository ID**, using `GET /user/installations/{id}/repositories`, which returns only the repositories that user can access. Recommended: yes.

**D2. The daily caps in the brief do not match Groq's real limit.** The brief's defaults are 30 files per installation and 800 globally, sized against Groq's 1,000 requests per day. The limit that binds first is Groq's **200,000 tokens per day** (README, checked Nov 2026). A file review sends up to 6,000 characters of diff plus the prompt, roughly 2,000 tokens, so Groq covers about **100 files per day in total**, not 800. Past that, every file falls through to Gemini (and private repositories get nothing if the Gemini flag is off). Options:

- **(Recommended)** Global cap counted in estimated Groq tokens (default 180,000 per day), per-installation cap of 10 files per day. 10 active installations can each get a full day's use.
- Keep 30 and 800 as written and accept that Gemini carries most of the load after the first ~100 files.

**D3. Session design.** I recommend an opaque random session ID in the cookie, with the session stored in MongoDB, over a signed JWT. Reasons are in section 3.2; the short version is that logout and "user revoked the App" must actually end a session, and a JWT cannot be revoked without a server-side list anyway.

**D4. What a signed-in user with no installations sees.** Recommended: the demo data plus an "Install AutoReviewer on a repository" call to action.

## 2. What changes, in one picture

```
Before:  browser ──▶ Vercel (static files)
         browser ──▶ Render API  (cross-origin, no login, all reviews)

After:   browser ──▶ Vercel ──┬─ static files
                              └─ /api/*, /auth/*  ──rewrite──▶ Render API
                                                    (cookie session, per-repo filter)
         GitHub ──webhooks──▶ Render API directly (unchanged)
```

The browser only ever talks to the Vercel origin, so the session cookie is first-party.

## 3. Phase B — Login and per-user data

### 3.1 Login flow

GitHub App user authorization (web flow), using the App's own client ID and secret. No new service. `@octokit/app` is already a dependency and includes the OAuth helpers; I will confirm that in Phase B and add nothing new if so.

1. `GET /auth/login?returnTo=/reviews/abc` — generates 32 random bytes of `state`, stores `state` and the validated `returnTo` in a short-lived (10 minute) httpOnly cookie, and redirects to GitHub.
2. GitHub redirects to `GET /auth/callback?code=…&state=…` on the **Vercel** origin (proxied to Render).
3. The server compares `state` to the cookie in constant time, deletes the state cookie (single use), exchanges the code for a user token, calls `GET /user`, creates a session and redirects to `returnTo`.

Security points:

- **CSRF on login:** the `state` check. A callback without a matching state cookie is rejected.
- **Open redirect:** `returnTo` must be a same-site path: starts with exactly one `/`, no `//`, no backslash, no scheme. Anything else becomes `/`. It is never sent to GitHub.
- **Session fixation:** a new session ID is always issued at login.
- **Scopes:** none requested. GitHub App user tokens carry the App's permissions; no email or profile scope is needed.

### 3.2 Session

- Cookie: `__Host-session`, value = 32 random bytes (base64url). Flags: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, no `Domain`. The `__Host-` prefix makes browsers refuse it unless those flags are set.
- Store: a `sessions` collection keyed by the **SHA-256 of the ID** (a database leak does not yield usable cookies), with a TTL index.
- Lifetime: 8 hours absolute. GitHub App user tokens expire after 8 hours by default, so the session ends when the token does and no refresh-token handling is needed. The user signs in again.
- The GitHub user token is stored in the session **encrypted** (AES-256-GCM, key derived from `SESSION_SECRET`), never sent to the browser.
- Logout deletes the session row, so the cookie is dead immediately.
- `github_app_authorization` webhook (`revoked`): delete all sessions for that user.

Why not a JWT: it cannot be invalidated on logout or revocation without a server-side deny list, and it would put the access state in a token the browser holds for hours. Why not `express-session` + `connect-mongo`: two dependencies to do roughly 80 lines of work, and it stores session IDs unhashed. The trade-off is that I own that code, so it gets its own tests and the Phase H security review.

### 3.3 The cross-domain cookie fix

`client/vercel.json` gets two rewrites **before** the SPA fallback:

```json
{ "source": "/api/:path*", "destination": "https://pr-sentinel-server.onrender.com/api/:path*" },
{ "source": "/auth/:path*", "destination": "https://pr-sentinel-server.onrender.com/auth/:path*" }
```

Consequences:

- **Client:** uses relative URLs (`/api/...`). `VITE_API_URL` is no longer needed in production. Local development uses a Vite dev-server proxy for `/api` and `/auth`, which also closes QA finding F13.
- **CORS:** the API stops granting any cross-origin access (it is same-origin now). `CLIENT_ORIGIN` stays, used for the post-login redirect and for an `Origin` check on state-changing requests.
- **CSP:** `connect-src` becomes `'self'` only (tighter than today). `img-src` adds `https://avatars.githubusercontent.com` for the avatar.
- **GitHub App callback URL:** `https://autoreviewerapp-mu.vercel.app/auth/callback`.
- **Webhooks:** unchanged, straight to Render.
- **Rate limiting:** behind the proxy, Render sees Vercel's address rather than the visitor's. Signed-in requests will be limited per session. For anonymous requests I need to measure which forwarded header carries the real client address through Vercel and Render before choosing the `trust proxy` setting. That is a Phase B verification step, not something I will assume.

### 3.4 Data isolation

- Every review stores `repoId` and `installationId`. **`repoId` is not stored today** (only `installationId`, `owner`, `repo`), so the webhook parser and model gain it, and existing reviews are backfilled at start-up (section 10).
- On each API request from a signed-in user, the server needs the set of repository IDs that user can access. It is fetched with the user's token and cached in the session for 5 minutes. Bounded: at most 20 installations and 1,000 repositories per user; beyond that the list is truncated and the UI says so.
- **Every** store query takes an access scope. There is no "unscoped" read function left for the API to call by mistake: `findReviews`, `findReviewById` and `getReviewStats` all require the scope argument.
- A review outside the scope returns **404**, identical to a non-existent ID, so IDs are not confirmed.
- If GitHub cannot be reached to refresh access, the request fails closed (demo data only), never open.

Tests that prove it: user A cannot list, fetch by ID, filter to, or see in stats/repo lists any review from user B's repositories; a member of an org installation cannot see a repository of that installation they lack access to; an expired session and a tampered cookie are treated as logged out; access removed on GitHub disappears after the cache window.

### 3.5 Public demo mode

- `PUBLIC_DEMO_REPOS=shondsouza/pr-sentinel-sandbox` (comma-separated). Logged-out visitors see only those repositories. If it is empty, logged-out visitors see nothing.
- Signed-in users see their own repositories plus the demo repositories, with demo rows labelled.
- `pr-sentinel-sandbox` is still **private** on GitHub. Its review text is already public through the dashboard; making the repository public is still your step, otherwise the demo PR links 404 for visitors.

### 3.6 UI

"Sign in with GitHub" button, avatar menu with the login name and "Sign out", a "Demo data" banner when logged out, an empty state with an install link for users with no installations, and a `/privacy` link in the footer.

## 4. Phase C — Privacy and data handling

- **Store less (audit).** From the model as it stands: no diff or source file is stored. Stored per review: repository name, PR number, title and URL, author login, commit SHA, file paths, and per comment the path, line, severity, category, message and suggestion. One honest caveat for the privacy page: **comment text is written by the LLM and can quote short pieces of the code it is commenting on.** I will also check that no log line includes diff content.
- **Uninstall = delete.** Subscribe to `installation` and `installation_repositories`. `installation.deleted` deletes that installation's reviews, usage counters and installation record. `installation_repositories.removed` deletes reviews for the removed repository IDs. A review that finishes after its installation was deleted must not be re-created; there will be a test for that race.
- **Retention.** `REVIEW_RETENTION_DAYS` (default 90). Implemented as an `expiresAt` date on each review with a TTL index, rather than a TTL on `createdAt`, so changing the number does not require rebuilding an index. Existing reviews are backfilled.
- **Privacy page** (`/privacy`) and a README section, in plain English: what is sent to Groq and Google Gemini (the diff of changed files, file paths), what is stored and for how long, how to delete it (uninstall, or remove a repository), that data is not sold. It will link to the providers' own terms and say that free-tier terms can differ from paid ones. I will read the current terms before writing it and will not paraphrase them as guarantees.
- **`ALLOW_GEMINI_FOR_PRIVATE_REPOS`** (default `false`). The webhook payload says whether the repository is private. When the flag is false, a private repository is reviewed by Groq only; if Groq fails, that file is reported as "could not be reviewed" instead of falling back. Documented with the reason: you choose which provider sees private code.

## 5. Phase D — Abuse and quota protection

- **Counters in MongoDB** (`usage` collection), one document per UTC day per installation and one global, updated with atomic increments so they survive restarts and concurrent reviews.
- **Caps:** per-installation files per day and a global cap (values depend on decision D2). The cap is checked before each file is sent to an LLM, so a PR can be partly reviewed.
- **When a cap is hit:** one short PR comment ("Daily review limit reached, reviews resume tomorrow (UTC)"), at most once per PR per day, so repeated pushes do not produce repeated notices.
- **Opt-outs**, all decided from the webhook payload with no extra API call: label `skip-sentinel`, `[skip sentinel]` in the title, draft PRs, PRs opened by bots. `ready_for_review` is added to the reviewed actions so a draft is reviewed when it is marked ready.
- **Kill switch:** `REVIEWS_PAUSED=true` makes the webhook answer 200 "ignored" with a log line. Note: those deliveries count as delivered, so they are not replayed later.

## 6. Phase E — Feedback and metrics

**Status: implemented** (branch `launch-phase-c`). Caveats: reactions added after a PR closes, or on PRs never closed, are not counted; and on uninstall the `installations` record keeps only the dates (the account name is erased).

- Each bot comment ends with one line asking for a 👍 or 👎 reaction.
- **Reading reactions: on `pull_request.closed`, not polling.** GitHub's list of a PR's review comments includes a reaction summary for each comment, so one request per closed PR collects everything. Polling would spend rate limit on PRs nobody touched. The cost: reactions added after the PR closes, or on PRs never closed, are not counted. Stated on the dashboard as "based on N votes".
- Stored per review: counts of 👍 and 👎 per comment. No reactor identities.
- Dashboard: a helpful-rate card, 👍 / (👍 + 👎), scoped like every other number.
- **Admin view** (`ADMIN_GITHUB_LOGINS`): installs, active installations, PRs and files reviewed per day, quota usage, helpful rate. Aggregates only, no repository names, paths or comment text. Non-admins get 404. This needs a small `installations` collection (account name, type, installed and removed dates), fed by the `installation` webhook.

## 7. Phase F — Reliability and monitoring

- **`/health`** is already cheap (no database query, reads the connection state). It always answers 200 so Render does not restart-loop, so a monitor must check the body (`"status":"ok"`), not the status code.
- **Monitor: a GitHub Actions scheduled workflow** in this repository that calls `/health`, and opens an issue (or comments on the open one) on failure. Free for a public repository and keeps everything in one place. Limits to know: scheduled runs can start late, and GitHub disables schedules in repositories with no activity for 60 days. **Implemented:** `.github/workflows/health-monitor.yml` plus `server/scripts/check-health.js` (unit-tested; reads the body, retries to ride out a cold start). Both schedules are documented in the README and the workflow; the default is every 10 minutes (keep-awake). Not yet run on GitHub: it needs pushing, and the `HEALTH_URL` variable is optional.
- **Keep-awake trade-off:** a ping at least every 14 minutes keeps the Render instance awake, which removes the ~30 second cold start (and the webhook timeout it causes), and one always-on service fits within Render's 750 free hours per month. A slower ping only monitors. I will give you both schedules and you pick.
- **Structured error logs** for every failed review: installation ID, repository ID, reason code. No code, no secrets.
- **Start-up redelivery test:** simulate a delivery GitHub marked as failed and prove the redelivered webhook is processed into a review.

## 8. Phase G — Beta onboarding

**Status: implemented** (`docs/BETA.md`, README "Install", `.github/ISSUE_TEMPLATE/`; the App description is at the end of BETA.md for you to paste).

`docs/BETA.md` and a README "Install" section (what it does, install link, cost, limits, privacy summary, opt-out, uninstall, how to report a problem); issue templates for a bug report and a "bad review comment"; and the text for the GitHub App's public description, for you to paste.

## 9. Phase H — Final check

**Status: done locally** (results in section 8 of `docs/QA_REPORT.md`; three Low findings fixed). The production checks are in the launch checklist, section 16.

Re-run the relevant QA checks plus the new ones (login, isolation, quotas, deletion, opt-outs); a security review of the auth code specifically (CSRF on login, cookie flags, session expiry, logout invalidation, open redirect on the callback, no cross-user data on any endpoint); update `docs/QA_REPORT.md` and the README test counts; hand you the ordered launch checklist.

## 10. Schema changes

| Collection            | Change                                                                                                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reviews`             | Add `repoId` (number, indexed), `repoPrivate` (boolean), `expiresAt` (date, TTL index), per-comment `reactions: { up, down }`, `feedbackCheckedAt`. New index `{ repoId: 1, createdAt: -1 }`. |
| `sessions` (new)      | `_id` = SHA-256 of the session ID, `userId`, `login`, `avatarUrl`, encrypted token, cached repo IDs and when they were fetched, `expiresAt` (TTL).                                            |
| `usage` (new)         | `_id` = `<UTC day>:<installationId>` or `<UTC day>:global`, counters, `expiresAt` (TTL, 7 days).                                                                                              |
| `installations` (new) | `installationId`, account login and type, `installedAt`, `removedAt`.                                                                                                                         |

**Backfill for the 5 existing reviews:** at start-up, reviews without `repoId` are looked up once through the installation and updated. A review that cannot be resolved keeps no `repoId` and is therefore visible to nobody except through the demo allow-list. It fails closed.

MongoDB Atlas M0 gives 512 MB; at a few kilobytes per review this is not a constraint for a beta.

## 11. New and changed endpoints

| Endpoint                                             | Change                                                                                                                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /auth/login`                                    | New. Starts the GitHub flow.                                                                                                                                       |
| `GET /auth/callback`                                 | New. Completes it, sets the session cookie.                                                                                                                        |
| `POST /auth/logout`                                  | New. Deletes the session. POST only, `Origin` checked.                                                                                                             |
| `GET /api/me`                                        | New. `{ user: null }` or the login, avatar, admin flag and whether access was truncated.                                                                           |
| `GET /api/reviews`, `/api/reviews/:id`, `/api/stats` | Now scoped to the caller. Stats gain the helpful rate. Responses mark demo rows.                                                                                   |
| `GET /api/admin/stats`                               | New. Admins only, 404 otherwise.                                                                                                                                   |
| `POST /webhooks/github`                              | Handles `installation`, `installation_repositories`, `github_app_authorization` and `pull_request.closed` / `ready_for_review`, plus opt-outs and the kill switch. |
| `GET /health`                                        | Unchanged.                                                                                                                                                         |

## 12. New environment variables

All entered by you. Auth variables are **optional at start-up**: if they are missing, login is disabled and the API serves demo data only. That way a deploy that lands before you have set them cannot crash the server.

| Variable                                         | Where  | Default | Secret  |
| ------------------------------------------------ | ------ | ------- | ------- |
| `GITHUB_CLIENT_ID`                               | Render | none    | no      |
| `GITHUB_CLIENT_SECRET`                           | Render | none    | **yes** |
| `SESSION_SECRET` (at least 32 random characters) | Render | none    | **yes** |
| `PUBLIC_DEMO_REPOS`                              | Render | empty   | no      |
| `ADMIN_GITHUB_LOGINS`                            | Render | empty   | no      |
| `ALLOW_GEMINI_FOR_PRIVATE_REPOS`                 | Render | `false` | no      |
| `REVIEW_RETENTION_DAYS`                          | Render | `90`    | no      |
| Daily cap variables (names depend on D2)         | Render | see D2  | no      |
| `REVIEWS_PAUSED`                                 | Render | `false` | no      |

`VITE_API_URL` on Vercel is removed at the end. `render.yaml` and the example env files are updated with placeholders only.

## 13. Risks

| Risk                                                                                                                                                          | Handling                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A data-isolation bug shows one user another's reviews.** The worst outcome of this whole project.                                                           | Scope is a required argument of every read; a dedicated isolation test suite; Phase H review; fail closed on any error; "Any account" is switched on last.               |
| **Deploy order breaks production** (new server without env vars, or new client without the rewrite).                                                          | Auth is optional at start-up; client and rewrite ship in the same commit; `PUBLIC_DEMO_REPOS` is set on Render before the push so the public dashboard never goes blank. |
| **Cold start through the Vercel proxy.** A proxied request to a sleeping Render instance may hit Vercel's proxy timeout before Render wakes (~30 s measured). | To be measured in Phase B. Mitigations: the client's existing retry and "server is waking" message, and the keep-awake ping from Phase F.                                |
| **Anonymous rate limiting behind the proxy** may treat all visitors as one client.                                                                            | Measure forwarded headers first; limit signed-in users per session.                                                                                                      |
| **Vercel Hobby is for non-commercial use.**                                                                                                                   | A free beta fits. If this ever charges money, hosting must be revisited.                                                                                                 |
| **Free LLM quota is small** (about 100 files per day on Groq).                                                                                                | Decision D2; caps with a visible notice; kill switch.                                                                                                                    |
| **Provider terms for free tiers** may allow uses of submitted data that paid tiers do not.                                                                    | Private repositories stay off Gemini by default; the privacy page links to the terms and makes no promises on the providers' behalf.                                     |
| **Hand-written session code.**                                                                                                                                | Small, fully tested, reviewed in Phase H; standard primitives only (`crypto.randomBytes`, SHA-256, AES-256-GCM, constant-time compare).                                  |
| **GitHub API rate limits** for access checks.                                                                                                                 | Cached 5 minutes per session, bounded page counts.                                                                                                                       |

## 14. Manual steps you will need to do

In order; the exact values and screens come with each phase.

1. Make `pr-sentinel-sandbox` public (still pending from the QA report).
2. **Render:** add `PUBLIC_DEMO_REPOS` before the first push of this work.
3. **GitHub App → General:** set the callback URL to `https://autoreviewerapp-mu.vercel.app/auth/callback`; generate a client secret.
4. **Render:** add `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET` (I will give you a command that generates one locally without showing it to me), `ADMIN_GITHUB_LOGINS`, and the cap variables.
5. **GitHub App → Permissions & events:** subscribe to `installation`, `installation_repositories` and `github_app_authorization` (the last is sent automatically; I will confirm).
6. **Vercel:** remove `VITE_API_URL` after the proxied build is verified.
7. **GitHub App:** paste the new public description.
8. Enable the monitoring workflow.
9. **Last, after everything is verified:** switch "Where can this GitHub App be installed?" to **Any account**.

## 15. Rollout order

Phases B to H are committed locally one at a time, each with all tests, lint, Prettier and build clean. Nothing is pushed until you say so. Because B changes how the client reaches the API, I recommend pushing B on its own first and verifying production before the rest.

## 16. Launch checklist (in this order)

Phase B is already live. Phases C to H are local commits on `launch-phase-c`. Each step says how to check it before moving on.

1. **Demo repository.** Make `shondsouza/pr-sentinel-sandbox` public, or accept that its reviews are shown to everyone (`PUBLIC_DEMO_REPOS`).
2. **GitHub App → Permissions & events.** Subscribe to `installation`, `installation_repositories` and `pull_request` (already on). `github_app_authorization` is sent automatically. Do this before the push so no uninstall is missed.
3. **Render env vars (optional ones).** `ADMIN_GITHUB_LOGINS=<your login>`. Leave `ALLOW_GEMINI_FOR_PRIVATE_REPOS`, `DAILY_FILES_PER_INSTALLATION`, `DAILY_GROQ_TOKENS`, `REVIEW_RETENTION_DAYS` and `REVIEWS_PAUSED` unset to use the defaults.
4. **Push.** Merge `launch-phase-c` into `main` and push. Wait for Render and Vercel to finish. Check: `/health` says `"status":"ok"`; the dashboard loads logged out and shows demo data; `/privacy` loads.
5. **Login.** Sign in, confirm you see only your repositories, sign out, confirm the old cookie is dead (reload shows demo data). Check `curl -sI https://autoreviewerapp-mu.vercel.app/api/me` shows `cache-control: no-store`.
6. **Rate-limit key.** Follow README "Check it"; set `TRUST_PROXY_HOPS=2` on Render if visitors share one bucket.
7. **Review path.** Open a PR in the sandbox: review arrives, each comment ends with the 👍/👎 line. Open a draft PR and one with `[skip sentinel]`: neither is reviewed. Close a PR after reacting: the helpful rate appears.
8. **Deletion.** Remove one repository from your installation: its reviews disappear from the dashboard. (Uninstalling fully deletes everything for that installation; only test that if you are happy to lose the demo history.)
9. **Admin.** Open `/admin` as yourself (numbers load) and in a private window (404 page).
10. **Monitoring.** In the repository's Actions tab, enable and run "health-monitor" once by hand; it should pass. Optionally set the `HEALTH_URL` variable.
11. **Kill switch drill (optional).** Set `REVIEWS_PAUSED=true`, push to a PR, confirm nothing is reviewed, unset it.
12. **GitHub App description.** Paste the text from the end of `docs/BETA.md`; set the homepage to the dashboard and the privacy URL to `/privacy`.
13. **Last: go public.** GitHub App → Advanced → "Make public" (Any account). Then install it from a second account if you have one and confirm that account cannot see your reviews.

If anything goes wrong after step 13: set `REVIEWS_PAUSED=true` (stops reviews), or make the App private again (stops new installs). Neither loses data.

## Phase B — as built

Built as planned (per-repository isolation, opaque hashed sessions in MongoDB, Vercel rewrites, demo mode), with these differences and additions:

- **CORS kept, read-only, without credentials.** The plan said the API would stop granting any cross-origin access. It still allows `GET` from `CLIENT_ORIGIN` and nothing else, and never allows credentials, so a cross-origin page can never carry the session cookie and sees demo data only. It costs nothing and keeps the old behaviour as defence in depth.
- **`TRUST_PROXY_HOPS`** (default 1) was added so the number of proxies in front of the server is a setting, not code. Signed-in users are rate limited per user, visitors per address. Whether it must be 2 behind the Vercel proxy is checked after deploy (README, "Check it"); until then, all visitors may share one bucket of 300 requests per 15 minutes.
- **`/api/me`** also returns `repoCount`, used to prompt a signed-in user with no repositories to install the App.
- **Session cookie name** is `__Host-session` in production (the browser enforces Secure, `Path=/` and no `Domain`) and `session` locally.
- **Start-up backfill** (`services/backfillRepoIds.js`) runs on every start and does one GitHub lookup per repository that has old reviews without a `repoId`. Reviews it cannot resolve stay invisible. It runs against whatever database the server starts with, so the first deploy migrates the 5 existing reviews.
- **Login code lives in** `server/src/auth/` (crypto, cookies, GitHub OAuth calls, sessions), `routes/auth.js` and `routes/access.js`. The OAuth calls use plain `fetch` so they can be tested with `nock`; the layering rule that only `github/` uses Octokit still holds.
- **Dashboard:** "Sign in with GitHub", an account menu with sign out, a "Demo data" banner, an install prompt, a Demo label on demo rows, notices for a failed or cancelled login and for GitHub being unreachable.
- **`VITE_API_URL` is gone.** The client calls its own origin. `VITE_INSTALL_URL` optionally overrides the install link.

Checked in a browser against a throwaway in-memory database (not production): logged-out, signed in with repositories (never sees another user's repository), signed in with none (install prompt), and sign out.

### Phase B: your manual steps (in this order)

1. Set `PUBLIC_DEMO_REPOS=shondsouza/pr-sentinel-sandbox` on Render **before** the push.
2. GitHub App → General: add the callback URL `https://autoreviewerapp-mu.vercel.app/auth/callback`; copy the Client ID; generate a client secret. (Optional for local testing: also add `http://localhost:5173/auth/callback`.)
3. Render: add `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `SESSION_SECRET` (generate it yourself, e.g. `openssl rand -base64 48`, and paste it; do not send it to me).
4. Push. Vercel and Render both redeploy; the first Render start backfills the existing reviews.
5. Remove `VITE_API_URL` from the Vercel project (it is no longer read).
6. Check the rate-limit key as described in the README and set `TRUST_PROXY_HOPS=2` on Render if the keys differ.

## Project names (renamed 2026-11-16)

The project is called **AutoReviewer**. Current external names, for reference:

| Thing             | Name now                                                                                                                                                                                     |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source repository | `shondsouza/Auto-reviewer`                                                                                                                                                                   |
| GitHub App        | `autoreviewer-app` (install page `https://github.com/apps/autoreviewer-app`)                                                                                                                 |
| Dashboard         | `https://autoreviewerapp-mu.vercel.app` (the older `autorevieweapp-mu` host, missing an "r", redirects to it)                                                                                |
| Demo repository   | `shondsouza/pr-sentinel-sandbox` (not renamed; `PUBLIC_DEMO_REPOS` matches by name)                                                                                                          |
| API host          | `https://pr-sentinel-server.onrender.com` (Render cannot change a service's address without recreating the service, so it stays; visitors never see it because the dashboard forwards to it) |

Renaming the demo repository later needs `PUBLIC_DEMO_REPOS` to list **both** names, because reviews already stored keep the repository name they were saved under.
