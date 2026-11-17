# AutoReviewer — Production QA Report

Date: 2026-11-16 · Target: https://autoreviewerapp-mu.vercel.app (dashboard) · https://pr-sentinel-server.onrender.com (API) · `shondsouza/pr-sentinel-sandbox`

Method: `curl` and small Node scripts for the API, GitHub CLI for PRs, the Chrome extension for browser checks (DOM inspection via script; screenshots only where useful), Lighthouse 12.2.1 via `npx`. No code, settings, env vars or data were changed during testing. The only writes were test PRs in the sandbox repo (left open as demos).

No secret values appear in this file.

## 1. Summary

**Verdict: Ready to show recruiters, with a short list of polish and hardening fixes.** The core pipeline works end to end in production and every correctness and security probe passed except the items below. Nothing found is Critical or High.

| Measure                                | Result                                                                                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests run                              | 62                                                                                                                                                                      |
| PASS                                   | 52                                                                                                                                                                      |
| FAIL (each maps to a finding)          | 10                                                                                                                                                                      |
| Findings                               | 0 Critical · 0 High · 4 Medium · 8 Low · 1 Info                                                                                                                         |
| Lighthouse (mobile emulation, default) | Performance **89** · Accessibility **100** · Best Practices **100** · SEO **82**                                                                                        |
| Web vitals                             | FCP 1.9 s · LCP 3.4 s · TBT 170 ms · CLS 0.034                                                                                                                          |
| Cold start (free-tier wake-up)         | **about 33 s** for the first API request after the instance had slept (a second request 9 s later still took 9.4 s). Warm: `/health` about 0.3 s, `/api/*` about 0.55 s |
| Local suites (re-run)                  | server 263/263, client 55/55                                                                                                                                            |

Worth knowing before an interview: the second review of the same PR re-posted comments on lines the first review had already flagged (F5), and the dashboard shows private-repo reviews to anyone with the URL (F1).

## 2. Findings

| ID  | Severity | Area                           | What is wrong                                                                                                                                                                                                                                               | How to reproduce                                                      | Suggested fix                                                                                                                                   | Effort |
| --- | -------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| F1  | Medium   | Security / privacy             | The dashboard API has no login, and the sandbox repo is **private**, yet its review text, file names and line numbers are readable by anyone. (Known limitation in the README; real exposure if the App is installed on private repos.)                     | `curl https://pr-sentinel-server.onrender.com/api/reviews`            | Short term: only store reviews for public repos, or install the App only on public repos. Long term: GitHub OAuth.                              | M–L    |
| F2  | Medium   | Webhook / errors               | A webhook body over the 1 MB limit returns **500** `INTERNAL_ERROR` instead of 413, and is logged as an unhandled error.                                                                                                                                    | `head -c 2000000 /dev/zero \| tr '\0' a` POSTed to `/webhooks/github` | In `errorHandler`, honour `err.status`/`err.type === 'entity.too.large'` (respond 413, log at warn). Add a test.                                | S      |
| F3  | Medium   | Security headers (Vercel site) | The dashboard sends only HSTS. No Content-Security-Policy, `X-Content-Type-Options`, `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy` or `Permissions-Policy`. (The API has full Helmet headers.)                                                     | `curl -I https://autoreviewerapp-mu.vercel.app/`                      | Add a `headers` block to `client/vercel.json` (CSP with `connect-src` limited to the API, `nosniff`, `DENY`, `no-referrer`).                    | S      |
| F4  | Medium   | Resilience / UX                | Cold start is about 33 s. A webhook that arrives while the server sleeps can exceed GitHub's 10 s timeout (the start-up redelivery recovers it, but the review is delayed). The dashboard's first load shows a spinner for that long (LCP 3.4 s even warm). | Leave the API idle about 15 min, then load the dashboard              | Free keep-alive ping (e.g. cron-job.org hitting `/health` every 10 min, within the 750 free hours), or keep the current message and redelivery. | S      |
| F5  | Low      | Review quality                 | A new commit's review re-posts comments identical to ones already on the PR (`demo/cart.js:3` and `demo/userService.js:7` appeared in both reviews of PR #3). Reads as noise on long-lived PRs.                                                             | Push a second commit to PR #3                                         | Before posting, drop findings whose path, line and message hash match an existing bot comment on the PR.                                        | M      |
| F6  | Low      | UX                             | A PR with only a lock file and an image gets **no feedback on GitHub** (no review or comment; by design in `reviewPullRequest.js`). The dashboard does record it as "0 reviewed, 2 skipped".                                                                | Open PR #4                                                            | Optional: post a one-line neutral comment, or keep silent and document it.                                                                      | S      |
| F7  | Low      | SEO / meta                     | No `<meta name="description">`, no favicon (`/favicon.ico` returns the HTML page), the same `<title>` "pr-sentinel" on every page, and `/robots.txt` returns HTML (Lighthouse: "13 errors"). SEO score 82.                                                  | Lighthouse; `curl -I .../favicon.ico`                                 | Add a description, an SVG favicon and `public/robots.txt`; set `document.title` per page.                                                       | S      |
| F8  | Low      | Routing                        | Unknown URLs, `/favicon.ico` and `/robots.txt` return HTTP 200 (SPA rewrite), i.e. soft 404s. The in-app 404 page itself is correct.                                                                                                                        | `curl -I .../does-not-exist`                                          | Add static files for the known ones; accept the rest as normal for an SPA.                                                                      | S      |
| F9  | Low      | Performance                    | One 649 KB JS bundle; Lighthouse flags 92 KiB unused JS. Performance 89.                                                                                                                                                                                    | Lighthouse                                                            | Lazy-load the detail route and the chart.                                                                                                       | M      |
| F10 | Low      | Error format                   | URLs containing a quote (`/api/reviews/%27 OR 1=1`) are blocked by Render's WAF with an **HTML** 403, not the API's JSON error shape. Harmless (the attack is blocked).                                                                                     | `curl .../api/reviews/%27%20OR%201%3D1`                               | None needed; worth knowing.                                                                                                                     | —      |
| F11 | Low      | Accessibility                  | No skip-to-content link; the chart SVG is focusable without an accessible name; 2 to 7 interactive elements are shorter than 32 px (mobile tap targets). Lighthouse accessibility is still 100.                                                             | DOM inspection                                                        | Add a skip link, label or `aria-hidden` the chart, raise control height.                                                                        | S      |
| F12 | Low      | UX                             | On the review page the `file:line` of each finding is plain text, not a link to that line on GitHub. On mobile the history table scrolls sideways inside its card.                                                                                          | Open a review page at 375 px                                          | Link to `prUrl/files` anchored to the file; switch the table to stacked cards on small screens.                                                 | S–M    |
| F13 | Info     | Local dev                      | `CLIENT_ORIGIN` now allows only the Vercel URL, so a local dashboard (`localhost:5173`) cannot call the production API.                                                                                                                                     | Compare CORS headers                                                  | Accept a comma-separated list of origins.                                                                                                       | S      |

## 3. All test results

### 1. End-to-end review

- PASS — Webhook to review through production (PR #3): bot review posted in about 30 s.
- PASS — Inline comments on real added lines: 5 comments, all on files and lines added by the PR.
- PASS — Comment cap: 5 of 11 findings posted, "the 5 most severe of 11" stated in the summary.
- PASS — No style or nitpick comments (all bug, security, logic or error handling).
- PASS — No `@mentions` in any bot comment.
- PASS — Summary body posted with commit SHA, duration and provider.
- PASS — Dashboard shows the review with matching counts (2 critical, 3 warning), repo and PR link.
- PASS — Second commit to the same PR (`60b581c`) produced a new review for the new head SHA (Groq plus Gemini fallback used).
- FAIL (F5) — Second review repeats comments already posted on the same lines.
- PASS — Redelivered the original `opened` webhook through the GitHub API (app JWT): GitHub shows 200, **no new review** (PR still has 2 reviews, dashboard totals unchanged). Idempotent.
- PASS — Lock file plus image PR (#4): both skipped, no review, no crash, recorded as completed with "0 reviewed, 2 skipped".
- FAIL (F6) — Nothing is posted on the PR when everything is skipped.

### 2. Dashboard, functional

- PASS — Home loads; stat cards (5 reviews, 20 issues, 10 critical, 1 repo) match `/api/stats`.
- PASS — Table rows (5) match `/api/reviews` (total 5).
- PASS — Severity filter (`?severity=critical`): 4 rows, correct (the lock-file PR has none).
- PASS — Filters live in the URL.
- PASS — Empty filter result: "No reviews match these filters" with "Clear filters".
- PASS — Review page: file, line, severity badge, suggestion, PR link (`rel=noopener noreferrer`, `target=_blank`).
- PASS — Deep link opened directly: no Vercel 404 (SPA rewrite works).
- PASS — Invalid review id (`garbage`): "Review not found".
- PASS — Valid-format but missing id: "Review not found".
- PASS — Unknown route: in-app "Page not found" with a link back.
- PASS — Browser back and forward: list, detail, list (5 rows), detail.
- PASS — Loading state: "Loading review… This is taking a while. The server runs on a free tier…" shown during the cold start.
- PASS — Console: no errors or warnings from the app (only two warnings from the testing browser extension).
- FAIL (F7/F8) — Soft 404 for unknown paths and static files.

### 3. UI, responsive, accessibility

- PASS — 375 px: no horizontal page scroll; stat grid 2 columns; table scrolls inside its own card.
- PASS — 768 px: no horizontal scroll.
- PASS — 1440 px: no horizontal scroll; 4-column stat grid.
- PASS — Colour contrast: all 26 distinct text colour and background pairs at 4.5:1 or better.
- PASS — One `<h1>`, a sensible `h2` hierarchy, `lang="en"`, header, main and footer landmarks.
- PASS — Table has an accessible label and `scope` on headers; selects have labels.
- PASS — Focus styles are defined (`focus-visible` outlines) on links, buttons and selects.
- PASS — Lighthouse accessibility 100, best practices 100.
- FAIL (F11) — No skip link; unlabeled focusable chart SVG; small tap targets.
- FAIL (F7) — Missing meta description and favicon; same title on every page.
- FAIL (F9) — Performance 89; large bundle.

### 4. API correctness

- PASS — `/health`: 200 with `db: connected`.
- PASS — `/api/reviews` default (200); `page=0`, `-1`, `999999`, `abc` (all 400 with JSON details); `limit=0`, `-5`, `100000`, `abc` (all 400).
- PASS — `severity=bogus`: 400. `foo=bar` ignored (200). Unknown repo: 200 with empty list.
- PASS — `/api/reviews/:id`: valid 200; valid-format missing 404; garbage 400.
- PASS — `/api/stats` totals match the review list and the dashboard.
- PASS — Unknown route, unknown API route, `DELETE`, `POST`, `PUT` on API paths: 404 JSON, never 500.
- PASS — Warm response times: `/health` about 0.3 s, `/api/stats` and `/api/reviews` about 0.55 s.

### 5. Security

- PASS — Webhook: unsigned 401; wrong signature 401; malformed signature header 401; bad JSON with a wrong signature 401; `GET` on the path 404.
- FAIL (F2) — Oversized unsigned body returns 500, not 413.
- PASS — CORS: Vercel origin allowed; `https://evil.example` and `null` get no `access-control-allow-origin`; preflight from an evil origin gets no CORS grant.
- PASS — API headers: CSP, HSTS, `nosniff`, `x-frame-options`, `referrer-policy`, COOP and CORP present; no `x-powered-by`.
- FAIL (F3) — Vercel site lacks CSP, `nosniff`, framing and referrer headers.
- PASS — Error leakage: no stack traces, file paths or library names in any error response.
- PASS — Rate limiting is configured: `ratelimit: "300-in-15min"` per client. (A 429 was not triggered: the limit is above the 150-request cap this test run allowed.)
- PASS — Frontend bundle: no keys, URIs or private key material; the only backend reference is the public API URL. No source map exposed (403).
- PASS — XSS: the client has no `dangerouslySetInnerHTML`, `innerHTML` or `eval`; comment text renders as React text; the PR link is only rendered when it passes `isGithubUrl`.
- PASS — The protected `...-shon-dsouzas-projects.vercel.app` alias is not linked in the README. (It is mentioned in `docs/SESSION_SUMMARY.md` only.)
- FAIL (F1) — Unauthenticated read access to private-repo reviews.

### 6. Resilience

- PASS — Cold start observed: about 33 s for the first request after idle; the server came back healthy and the data was intact.
- PASS (by design) — Missed-webhook recovery on start-up: confirmed in the code and README; the redelivery path itself was exercised by the manual redelivery test in section 1. A natural sleep-time webhook was not reproduced.
- FAIL (F4) — Cold start can exceed GitHub's 10 s webhook timeout.

### 7. Repo and docs

- PASS — README live link works (dashboard 200; the API link is `/health`).
- PASS — No secret values in README, docs, `render.env.example` or `.env.example` (the private key line is a placeholder).
- PASS — `git status` clean; local `main` equals `origin/main`.
- PASS — Test counts: server 263/263, client 55/55 (README makes no numeric claims; the 318 total is correct).

## 4. Demo links (left open)

- https://github.com/shondsouza/pr-sentinel-sandbox/pull/3 — all four demo files plus a second commit (two reviews)
- https://github.com/shondsouza/pr-sentinel-sandbox/pull/4 — lock file and image only (skipped)
- https://github.com/shondsouza/pr-sentinel-sandbox/pull/2 — earlier end-to-end check (before this QA run)

## 5. Not tested

- **Error state with the API unreachable, live.** Needs a local build with a bad `VITE_API_URL`; the client's unit tests cover it, but I did not run it in a browser.
- **Natural cold-start webhook recovery.** I could not wait for a real spin-down with a webhook in flight; I verified the redelivery path and read the code.
- **429 threshold.** The limit is 300 per 15 minutes; the test cap was about 150 requests.
- **Full Render log review.** Render's Events page shows only deploys (no crashes). I did not read the full application log. What to look for: `unhandled request error` (expected once, from my oversize-body test), `review failed`, `MongooseServerSelectionError`.
- **Real keyboard walk-through (pressing Tab).** I listed the focusable elements and checked the focus styles in code, but did not press keys and look at the focus rings.
- **Safari, Firefox, real phones, light mode.** Layout was checked with a Chromium viewport only.
- **Pixel-level mobile review.** Widths were checked by measurement (iframe at 375, 768 and 1440 px), not by screenshots.

## 6. UI/UX pass (local only, not yet deployed)

After the QA run, a UI/UX improvement pass was made in `client/` in response to the findings. It is **not pushed or deployed yet**. Verified locally against production data (read-only proxy) with a production build.

| Finding             | What changed                                                                                                                                                                                                                                             | Result                                                                              |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| F7 meta and favicon | Meta description, theme colour, SVG favicon, `robots.txt`, per-page `<title>` ("Page · AutoReviewer")                                                                                                                                                    | Lighthouse SEO 82 to **100**                                                        |
| F11 accessibility   | Skip-to-content link, focusable `<main>`, controls and links at least 36 px tall (0 elements under 32 px at 375, 768 and 1440 px, was 2 to 7)                                                                                                            | Accessibility stays **100**                                                         |
| F12 UX              | Finding `file:line` now links to that exact line of the PR diff (GitHub's `#diff-<sha256(path)>R<line>` anchor; hash checked against GitHub's known README anchor); mobile table shows the date under the title and no longer scrolls sideways at 375 px | Verified in the browser                                                             |
| New                 | Header "Source" link, "4.0 per review" and "Worth a look first" hints on stat cards, critical count in red                                                                                                                                               | Verified in the browser                                                             |
| F9 performance      | Not addressed (bundle still about 650 KB; lazy-loading the chart is a separate change)                                                                                                                                                                   | Local Lighthouse performance 96 (localhost, not comparable with the production run) |

Not changed in this pass (backend or hosting changes, awaiting your decision): F1 to F6, F8, F10, F13.

Client tests: 67/67 (was 55; 12 new tests for the diff link, finding card, page titles, skip link, source link and stat tone). Lint and Prettier are clean and the production build succeeds.

## 7. Decisions and status of every finding

| ID  | Severity     | Decision                                                                                                                                                                                                                                                                                          | Status                                                                                                                                                                                                                                                                                 |
| --- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | Medium       | The owner makes `pr-sentinel-sandbox` public (their action, no code change). The README now says the dashboard is public by design, that only the demo repo is installed, and that authentication is planned for DLC 1.                                                                           | **Accepted, documented.**                                                                                                                                                                                                                                                              |
| F2  | Medium       | Fix. `errorHandler` answers 413 `PAYLOAD_TOO_LARGE` (JSON) for an oversized body and logs it as a warning, not an error.                                                                                                                                                                          | **Fixed**, with a test (the old test only asserted "400 or higher").                                                                                                                                                                                                                   |
| F3  | Medium       | Fix. `client/vercel.json` now sets a Content-Security-Policy (scripts only from the app; `connect-src` only the app and the API origin; no framing, plugins or `<base>` tricks; no `unsafe-eval`), `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy`. | **Fixed.** Verified in a local production build: dashboard, review page and chart toggle load with zero console errors and zero policy violations; controls confirm the policy is enforced (a fetch to another origin and an inline script were both blocked). A test pins the policy. |
| F4  | Medium       | No code change. GitHub App delivery history checked: 13 deliveries (2026-11-16), all 200 or 202, none timed out, none slower than 5 s, none needing a redelivery. Listed under Known limitations in the README.                                                                                   | **Documented.** Caveat: no webhook was ever sent into a sleeping server, so the recovery path is by design, not observed.                                                                                                                                                              |
| F5  | Low (M)      | Not an effort-S item.                                                                                                                                                                                                                                                                             | **Deferred.**                                                                                                                                                                                                                                                                          |
| F6  | Low (S)      | Behaviour is a design choice (a comment on every lock-file-only PR could be noise), so it is documented, not changed.                                                                                                                                                                             | **Documented** in the README.                                                                                                                                                                                                                                                          |
| F7  | Low (S)      | Fix.                                                                                                                                                                                                                                                                                              | **Fixed** (section 6).                                                                                                                                                                                                                                                                 |
| F8  | Low (S)      | Real `favicon.svg` and `robots.txt` now exist. Remaining soft 404s for unknown paths are inherent to an SPA.                                                                                                                                                                                      | **Fixed where possible; rest accepted.**                                                                                                                                                                                                                                               |
| F9  | Low (M)      | Not an effort-S item.                                                                                                                                                                                                                                                                             | **Deferred** (lazy-load the chart).                                                                                                                                                                                                                                                    |
| F10 | Low          | Render's WAF behaviour; harmless.                                                                                                                                                                                                                                                                 | **No action.**                                                                                                                                                                                                                                                                         |
| F11 | Low (S)      | Fix.                                                                                                                                                                                                                                                                                              | **Fixed** (section 6).                                                                                                                                                                                                                                                                 |
| F12 | Low (S to M) | Fix.                                                                                                                                                                                                                                                                                              | **Fixed** (section 6).                                                                                                                                                                                                                                                                 |
| F13 | Info (S)     | Server env parsing change; not a Low finding.                                                                                                                                                                                                                                                     | **Deferred.**                                                                                                                                                                                                                                                                          |

### Deferred (not done, by decision)

- **F5** Skip comments that duplicate ones already posted on the same PR (needs a lookup of existing bot comments; effort M).
- **F9** Lazy-load the chart library to shrink the 650 KB bundle (effort M).
- **F13** Accept a comma-separated list in `CLIENT_ORIGIN` so a local dashboard can call the production API (effort S, server change).
- **Optional keep-alive** for the Render free tier (a free uptime pinger on `/health`) to avoid the cold start.
- **Authentication** for the dashboard (GitHub OAuth): DLC 1.

## 8. Phase H: final check before launch (2026-11-17, local)

Scope: the launch work in `docs/LAUNCH_PLAN.md` (phases C to G, on branch `launch-phase-c`, not yet pushed). Everything here was checked locally against the automated suites and by reading the code. **Nothing in this section was tested in production**: the production re-test is part of the launch checklist (section 16 of the launch plan).

| Check                                  | Result                                                   |
| -------------------------------------- | -------------------------------------------------------- |
| Server tests                           | 441/441 (38 files), run three times in a row             |
| Client tests                           | 103/103 (20 files)                                       |
| ESLint, Prettier (both packages)       | Clean                                                    |
| Client production build                | Succeeds (the existing bundle-size warning, F9, remains) |
| `npm audit --omit=dev` (both packages) | 0 vulnerabilities                                        |

Covered by the suites: login and sessions (`auth.test.js`, `authCrypto.test.js`), per-repository isolation (`isolation.test.js`, `repoAccessList.test.js`), quotas and opt-outs (`quota.test.js`, `webhook.test.js`), deletion and retention (`privacy.test.js`), feedback (`feedback.test.js`), failure logs and start-up redelivery (`failureLogs.test.js`, `startupRecovery.test.js`).

### Security review of the auth code

Read in full: `server/src/auth/*`, `routes/auth.js`, `routes/access.js`, `routes/api.js`, `app.js`, the session store and the scope filter in `store/reviewRepository.js`.

| Area                      | Verdict | Notes                                                                                                                                                                                                                                |
| ------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CSRF on login             | OK      | Random 192-bit `state` in a signed, HttpOnly, SameSite=Lax cookie scoped to `/auth`; compared in constant time; single use; a callback without it creates no session.                                                                |
| Cookie flags              | OK      | `__Host-session` in production: HttpOnly, Secure, SameSite=Lax, `Path=/`, no `Domain`. The cookie holds a 256-bit random id; the database holds only its SHA-256.                                                                    |
| Session expiry            | OK      | At most 8 hours and never longer than the GitHub token; checked on every read (not only by the TTL index); no sliding renewal.                                                                                                       |
| Logout invalidation       | OK      | POST only; deletes the server-side session, so a copied cookie stops working; cross-site `Origin` refused.                                                                                                                           |
| Open redirect on callback | OK      | `returnTo` never goes to GitHub; only same-origin paths are accepted (`//host`, `/\\host`, absolute URLs, control characters and long values become `/`).                                                                            |
| Cross-user data           | OK      | Every read takes a required scope (it throws without one); an empty scope matches nothing; out-of-scope ids answer the same 404 as missing ones; access is per repository, re-checked with GitHub every 5 minutes, and fails closed. |
| Token storage             | OK      | AES-256-GCM with a random IV; a changed secret or tampered value ends the session; tokens and codes are never logged.                                                                                                                |
| Revocation                | OK      | A token GitHub rejects ends the session; `github_app_authorization` revoked deletes all of that user's sessions.                                                                                                                     |
| Admin endpoint            | OK      | 404 for everyone not in `ADMIN_GITHUB_LOGINS`; aggregates only.                                                                                                                                                                      |

### Findings and fixes

| ID  | Severity | What                                                                                                                                                                                 | Status                                                                                              |
| --- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| H1  | Low      | `/api/*` and `/auth/*` responses carried no `Cache-Control`. They differ per user and pass through Vercel's proxy; nothing was observed being cached, but nothing forbade it either. | **Fixed:** `Cache-Control: no-store` and `Vary: Cookie` on both, with a test.                       |
| H2  | Low      | Signing in again left the browser's previous session alive in the database until it expired.                                                                                         | **Fixed:** the callback deletes it, with a test.                                                    |
| H3  | Low      | The queue measured `minIntervalMs` from the planned start, so a late timer could shorten the gap between two LLM calls (seen as a flaky test: 25 ms instead of 40 ms).               | **Fixed:** the gap is measured from the real start; the test passed in three consecutive full runs. |
| H4  | Info     | `/api` looks up the session before the rate limiter runs, so a flood of forged cookies costs one indexed lookup each before being limited.                                           | Accepted (cheap `_id` lookup; needed so signed-in users get their own bucket).                      |
| H5  | Info     | Behind Vercel's proxy all logged-out visitors may share one rate-limit bucket until `TRUST_PROXY_HOPS` is verified in production.                                                    | On the launch checklist.                                                                            |
| H6  | Info     | `PUBLIC_DEMO_REPOS` matches by repository name and shows those reviews to everyone. The demo repository was private at the last QA pass (F1).                                        | On the launch checklist: make it public (or accept that its reviews are public) before launch.      |

### Not tested

- Anything in production: the real GitHub login round trip, cookies through the Vercel rewrite, the `installation` and `github_app_authorization` webhooks from GitHub, uninstall deletion on real data, the health-monitor workflow on GitHub, and the issue templates as rendered by GitHub.
- A real quota exhaustion against Groq (the caps are tested with injected counters).
