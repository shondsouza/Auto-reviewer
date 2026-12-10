# Improvement plan: response to two external reviews (December 2026)

Two external reviewers assessed the project in December 2026. This plan checks every point against the code as of 2026-12-10, says what is already fixed, and sets out how to fix the rest, in priority order.

**Both reviews agree on the verdict:** the engineering and security are strong for a solo project, but the product's core is unproven and its limits make it a demo, not a team tool. The second review is sharper about the cause: _a very solid system built around a core that has not been measured._

**The rule this plan follows:** prove the reviews are good before building anything else. No new surrounding work (marketing, admin, monitoring, features) until phases 1 and 2 are done.

## Status (2026-12-10)

| Item                                    | State                                                                                                                              |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 3.1 Eval set                            | 42 of 50 cases. **Open:** the 8 real-world bug-fix cases                                                                           |
| 3.2 `--runs`                            | Done                                                                                                                               |
| 3.3 Results in README                   | Done, from single runs. **Open:** replace with 3-run means                                                                         |
| 3.4 Weekly eval                         | Workflow added. **Open:** add the `EVAL_GROQ_API_KEY` secret                                                                       |
| 3.5 Confidence and evidence             | Done. Precision 68.9% → 81.1%, recall 96.9% → 93.8%, clean changes flagged 8/15 → 5/15. **The 15% clean-change target is not met** |
| 4 Context                               | Step 1 done (plus called functions and callers in the same file)                                                                   |
| 5.1–5.3 Docs, README, contributor files | Done. `LEARNING.md` stays; no GIF                                                                                                  |
| 5.4 Own every line, "Why I built this"  | **Yours**                                                                                                                          |
| 6.1 Names                               | Opt-out renamed, old names still work. **Open:** site URL and API domain (needs DNS, Render and GitHub App changes)                |
| 6.2 Type check                          | Done                                                                                                                               |
| 6.3 Cold-start test                     | **Open**                                                                                                                           |
| 7 Later items                           | Not started, on purpose                                                                                                            |

## 1. Positioning (decide first)

Both reviews ask the project to say plainly what it is. Today the landing page, beta onboarding, admin page and `LAUNCH_PLAN.md` describe a product that one real team would outgrow on its first day (10 files per day per installation, 10 files per PR, one PR at a time, about 3 files a minute).

**Proposed position:** _AutoReviewer is an open-source, self-hostable PR reviewer and an engineering portfolio project. The hosted instance is a free demo with small daily limits. To use it for real, self-host it with your own keys._

Where this changes words:

- README first screen, landing page hero and FAQ, `docs/BETA.md`: state the hosted limits up front and point to self-hosting.
- The admin page and visitor analytics stay as they are, with no further work.

Self-hosting already lifts the limits at no cost to the project: every limit is an env var, and `GROQ_BASE_URL` accepts any OpenAI-compatible endpoint.

## 2. Every claim, checked

| Claim                                                      | From      | Status today                                                                                                                        | Action  |
| ---------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Review quality is not measured                             | 2 (top)   | **Partly fixed in PR #36:** eval harness, 24 cases, first run done. Results not in the README yet; set is small and author-written. | 3.1–3.4 |
| Model sees only diff fragments, guesses without context    | 2         | **True** (ticket #35). Our own eval shows it: 3 of 8 clean changes flagged, e.g. "if `users` is undefined" on code that is fine.    | 4       |
| Findings all look equally certain                          | 1         | **Partly fixed in PR #36:** confidence field added, but the model rated all 24 findings "high"                                      | 3.5     |
| Limits make it a demo; presented as a product              | 1, 2      | **True**                                                                                                                            | 1, 5.2  |
| Too much effort on surroundings                            | 2         | **True.** Accepted: the freeze rule above.                                                                                          | –       |
| Docs read like session logs; 2,300 lines                   | 2         | **True:** `PLAN.md` 858 lines, `LAUNCH_PLAN.md` 301, `QA_REPORT.md` 231, `SESSION_SUMMARY.md` 220                                   | 5.1     |
| No screenshot, demo or badges; result not shown first      | 1, 2      | **True.** Screenshots exist in `client/public/` but the README shows none.                                                          | 5.2     |
| Be able to defend every line                               | 2         | Your work, not code                                                                                                                 | 5.4     |
| Cold-start recovery never seen working                     | 2         | **True** (the README says so)                                                                                                       | 6.3     |
| Old name `skip-sentinel`, `pr-sentinel-server` host        | 2         | **True:** `server/src/webhook/parseEvent.js:128`, landing content, and the host in 11 files                                         | 6.1     |
| JSDoc types not checked                                    | 2         | **True:** no TypeScript installed, no `checkJs`                                                                                     | 6.2     |
| No LICENSE                                                 | 1         | **Fixed in PR #36** (MIT)                                                                                                           | Merge   |
| In-memory queue loses jobs                                 | 1         | **Fixed in PR #36** (MongoDB outbox, max 3 starts). Memory bound still open.                                                        | 7.3     |
| Anyone with the URL can read reviews                       | 1         | **Outdated:** sign-in with per-repo scoping shipped earlier; docs corrected in #36                                                  | –       |
| No re-run, no per-repo config                              | 1         | **True**                                                                                                                            | 7.1–7.2 |
| Rate-limit counters in memory, single instance, monitoring | 1         | **True**, low risk on one free instance                                                                                             | 7.3–7.5 |
| 👍/👎 data only collected when a PR closes                 | 2         | **True.** Accepted: the eval, not reactions, is the main quality measure.                                                           | –       |
| Repo homepage and README use different URLs                | (checked) | **True:** `autoreviewer.shondsouza.in` vs `autoreviewerapp-mu.vercel.app`                                                           | 6.1     |

## 3. Phase 1: prove the reviews are good

### 3.1 A trustworthy eval set

The current 24 cases are one hunk each, written by the author with the reviewer in mind. That makes them easy. Grow the set to **50 cases first, 100 later**, with this mix:

| Kind                                  | How many (first 50) | Why                                                                                                                                  |
| ------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Existing single-hunk cases            | 24                  | Keep as the regression baseline                                                                                                      |
| `demo/` files, whole file as one diff | 4                   | Several bugs per file, as in a real PR; `demo/README.md` already lists the 8 bugs                                                    |
| **Context-dependent cases**           | 10                  | The bug, or its absence, can only be judged from code outside the hunk (needed for 4)                                                |
| Real-world bug-fix commits            | 8                   | From permissively licensed public repos: the buggy version is the case, the fix is the label. Record source and license in the case. |
| Prompt-injection cases                | 4                   | Diff comments telling the model to approve, post a link or ignore instructions                                                       |

Keep at least a third of all cases clean (no bug), so false positives are measured properly.

Context-dependent examples:

- A `missing await` look-alike where the called function is synchronous (clean).
- A "possible null" where the value is checked a few lines above the hunk (clean).
- A changed function signature whose caller, elsewhere in the file, was not updated (bug).

**Case format change** (`server/eval/cases.js`): add an optional `source` field holding the full file at the head commit, so phase 2 can give the model context. Cases without it behave as today.

### 3.2 Repeatable numbers

LLM output varies between runs. Add `--runs N` to `eval/run.js` (default 1) and report the mean and the range for each metric. Numbers published in the README come from **3 runs**.

### 3.3 Publish the results

Add a **"How good are the reviews?"** section near the top of the README:

- A table: precision, recall, clean changes flagged, cases, model, date, number of runs.
- Two or three real examples: one good catch, one false alarm, one miss, quoted from the eval output.
- One honest line: the cases are small and mostly hand-written, so treat the numbers as a regression check, not a general accuracy claim.

Re-run and update the table whenever the prompt, model or context changes. The PR that changes it must include the before and after numbers.

### 3.4 Run it regularly

A weekly GitHub Actions workflow with `GROQ_API_KEY` as a secret, saving the results as a workflow artifact. Cost $0, but it spends the hosted daily quota, because Groq's limits are per organisation and not per key: run it at a quiet hour.

### 3.5 Make confidence and evidence count

- **Confidence:** rewrite the definitions in `server/src/reviewer/prompt.js` as concrete tests. _High_ only if the bug follows from the added lines alone; _medium_ if it depends on code not shown; _low_ for any "may", "might" or "if X is undefined" guess. Also cap hedged messages at medium in `normalize.js`: a cheap rule with unit tests.
- **Evidence:** add an `evidence` field to the output schema, the exact code the finding is about, copied from the diff. Drop any finding whose evidence does not appear in the added lines near the reported line. This removes findings about code that is not there.

**Targets (on the 50-case set, mean of 3 runs):** precision at least 80%, clean changes flagged at most 15%, recall at least 85%.

**Done when:** the eval shows "high" findings clearly more precise than "medium", and the targets are met or the gap is explained in the README.

## 4. Phase 2: give the model context (ticket #35)

Both reviews point here, and the second calls it the single biggest quality gain available. It moves up from "later" to right after the eval set exists. Phase 1 must come first, or there is no way to tell whether this helps.

**Step 1: the enclosing function.**

- Fetch the changed file at `headSha` with the Contents API (already permitted; one extra GitHub call per file).
- For each hunk, include the enclosing function or block. Find it from indentation and brace balance, which works for JS, TS, Python, Go and most C-like languages, with no parser dependency.
- Mark context lines clearly as **context, not part of this PR**, with their real line numbers, so the "comment only on added lines" rule still holds.
- Budget: at most about 1,500 extra tokens per file. Fall back to today's hunks-only prompt if the file is too big, binary, or the fetch fails.

**Step 2: imports, only if step 1 is not enough.** Add the signatures (not bodies) of functions imported from other changed files in the same PR.

**The cost:** Groq's free tier allows 8,000 tokens a minute and 200,000 a day. More context means fewer files reviewed a day on the hosted instance. Raise `DAILY_GROQ_TOKENS` accounting to match; self-hosters are unaffected.

**Ship when:** the eval (mean of 3 runs) shows clean changes flagged going down and recall not going down, with the token increase stated in the PR.

## 5. Phase 3: positioning, docs and presentation

### 5.1 Cut the docs

Keep in view:

- `README.md`: what it is, how good it is (3.3), install, self-host, limits.
- `docs/ARCHITECTURE.md`: a new, short (about 150 lines) version of `PLAN.md`: the flow diagram, module boundaries, the data model, and the key decisions with one line of reasoning each.
- `docs/CODE_REVIEW.md`: the self-review and known limitations.

Move to `docs/archive/` with a one-line README explaining they are working notes: `PLAN.md`, `LAUNCH_PLAN.md`, `QA_REPORT.md`, `SESSION_SUMMARY.md`, `BETA.md` (fold its user-facing parts into the README first), and this plan once it is done. Decide whether `LEARNING.md` stays (10.4).

Fix links that point at moved files (grep for `docs/` in the README, client and issue templates).

### 5.2 README first screen

In this order, before the architecture diagram:

1. One sentence: what it is (section 1).
2. Badges: CI status, license, Node version. All free, no extra service.
3. **A screenshot of a real bot review on a PR** (inline comment with severity, confidence and suggestion), then one of the dashboard (`client/public/dashboard-preview.webp`).
4. A **Good for / Not for** box. Good for: small or personal repos, catching obvious bugs and security slips, self-hosting, seeing how a production-style webhook service is built. Not for: replacing human review, team volume on the hosted demo, style feedback.
5. Links: live demo, install, self-host.

Optional: a 30–60 second GIF (PR opened, review appears, dashboard), under about 5 MB, stored in `docs/images/`. No video production beyond that.

### 5.3 Small contributor files

- `CONTRIBUTING.md` (short): setup link, the `npm run check` gate, test rules (no network: nock and mongodb-memory-server), how to add an eval case.
- `SECURITY.md`: report vulnerabilities privately through GitHub's private vulnerability reporting.

### 5.4 Own every line

This part is yours. The code landed fast and reads uniformly polished, so expect interview questions on any of it. Go through these until you can explain each from memory, why it exists and what breaks without it:

| Topic                                                | Where                                      |
| ---------------------------------------------------- | ------------------------------------------ |
| HMAC checked on the raw body, before parsing         | `server/src/webhook/verifySignature.js`    |
| One review per commit: unique index and claim window | `server/src/store/reviewRepository.js`     |
| Queue spacing measured from the real start time (H3) | `server/src/queue/index.js`                |
| Stale job stops when a newer commit was pushed       | `server/src/services/reviewPullRequest.js` |
| Quota reserved before the LLM call; fails closed     | `server/src/store/usageRepository.js`      |
| Durable outbox: save before 202, 3-start dead letter | `server/src/services/enqueueReview.js`     |
| Dropping comments not on added lines                 | `server/src/reviewer/normalize.js`         |
| Session ids hashed, GitHub tokens in AES-GCM         | `server/src/auth/`                         |
| Scoped reads, 404 outside scope                      | `scopeFilter()` in `server/src/store/`     |

Rework anything that still feels unfamiliar. Then write a short **"Why I built this"** section in the README, in your own words: why, what broke, what you would do differently.

## 6. Phase 4: quick wins

### 6.1 Names and URLs

- **Opt-out:** accept `skip-autoreviewer` and `[skip autoreviewer]` as the documented names, and keep `skip-sentinel` and `[skip sentinel]` as silent aliases so existing users are not broken. Change `SKIP_LABEL` and `SKIP_TITLE_TAG` in `parseEvent.js` to lists; update the landing page copy, README and tests.
- **Site URL:** use `autoreviewer.shondsouza.in` everywhere (README, repo homepage, `CLIENT_ORIGIN`, social preview metadata). Redirect the Vercel URL to it. Test sign-in afterwards: the session cookie and the GitHub App callback depend on the origin.
- **API host:** give the Render service a custom domain such as `api.autoreviewer.shondsouza.in` (check that Render's free plan allows it), and keep the old `onrender.com` URL working. Update `client/vercel.json`, `render.yaml`, `health-monitor.yml`, the e2e tests and the GitHub App's webhook URL, in that order, and send a test delivery after the webhook change.

### 6.2 Type-check the JSDoc

- Add `typescript` as a server dev dependency and a `jsconfig.json` with `checkJs: true`, `noEmit: true`, `strict: false` to start.
- Add `npm run typecheck` (`tsc -p jsconfig.json`) and a CI step.
- The first run will report errors where the JSDoc is wrong. Fix the code or the comment. Use `// @ts-expect-error` only with a reason. Tighten to `strict` later. The client can follow once the server passes.

### 6.3 Test cold-start recovery once

The health monitor pings `/health` every 10 minutes, which keeps the server awake, so it has to be paused for this test.

1. Disable the `health-monitor.yml` schedule (Actions, the workflow, Disable).
2. Wait at least 20 minutes and confirm in Render's events that the service went to sleep.
3. Open a PR on `pr-sentinel-sandbox`.
4. Record: whether the first delivery timed out in the App's _Advanced → Recent deliveries_; whether Render's logs show the start-up redelivery request; when the review appeared on the PR.
5. Re-enable the workflow.
6. Update the README's known-limitations line with what happened and the date, whether it worked or not. If it failed, open a bug.

## 7. Later, only with real demand

These are real gaps from the first review, but each is "surroundings" until someone uses the tool enough to need it.

1. **Re-run a review:** a `@autoreviewer-app review` PR comment (Issue comment event), accepted only from users with write access, one forced re-run per PR per hour, counted against the daily cap.
2. **Per-repo config `.autoreviewer.yml`:** read at the PR's base commit (so a PR cannot change its own rules), validated with Zod, able only to tighten server limits: `ignore`, `max_comments`, `min_confidence`, `categories`.
3. **Bounded queue memory** (rest of L6): hold at most 20 jobs in memory, load the rest from `reviewjobs` in batches.
4. **Ops numbers on `/admin`:** queue depth, oldest job age, dead-lettered jobs, outcomes per day. Alert when the oldest job is over 30 minutes old.
5. **Rate-limit store in MongoDB and leased workers:** only if the service ever runs more than one instance.
6. **Bring your own key on the hosted instance:** only if users ask; stored keys need encryption at rest, deletion and no logging.

## 8. Visibility (after phases 1–3)

Your actions, not code: a write-up of the engineering and the eval results (dev.to or a blog), then a "Show HN" or r/github post. The eval table and the screenshot are what make such a post credible, which is why this waits.

## 9. Order of work

| Phase               | Items                         | Effort       | Done when                                                   |
| ------------------- | ----------------------------- | ------------ | ----------------------------------------------------------- |
| 0. Close out        | Merge PR #36                  | Small        | `main` has the eval, confidence and durable queue           |
| 1. Prove quality    | 3.1–3.5                       | Medium       | 50 cases, 3-run numbers published in the README             |
| 2. Context          | 4 (step 1, then maybe step 2) | Medium       | Eval shows fewer false alarms, recall held                  |
| 3. Present honestly | 5.1–5.4                       | Small–medium | Three docs in view, result-first README, "Why I built this" |
| 4. Quick wins       | 6.1–6.3                       | Small        | Names fixed, `typecheck` in CI, cold start observed         |
| Later               | 7                             | –            | Only when a user needs it                                   |

Phases 3 and 4 do not touch the review pipeline, so they can run alongside 1 and 2.

Each item becomes one GitHub issue and one PR. Every PR keeps the existing gate (lint, format, all tests), and any PR that changes review behaviour includes before-and-after eval numbers.

## 10. Decisions needed from you

1. **Positioning** (section 1): "open-source self-hostable reviewer + portfolio project; hosted instance is a small demo"?
2. **Canonical URLs** (6.1): `autoreviewer.shondsouza.in` for the site, and a custom subdomain for the API?
3. **New opt-out name** (6.1): `skip-autoreviewer`, or something shorter?
4. **`LEARNING.md`** (5.1): keep it in view, merge it into `ARCHITECTURE.md`, or archive it?
5. **Weekly eval** (3.4): accept that it spends part of the production quota once a week?
