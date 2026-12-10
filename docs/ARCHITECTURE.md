# Architecture

## Flow of one pull request

```mermaid
flowchart TD
  GH[GitHub] -- webhook --> WH[webhook/: verify HMAC, validate, de-duplicate]
  WH -- save job, then 202 --> DB[(MongoDB)]
  WH --> Q[queue/: one PR at a time]
  Q --> S[services/reviewPullRequest]
  S -- claim the commit --> DB
  S -- changed files, surrounding code --> GH
  S --> R[reviewer/: prompt, validate, rank]
  R --> LLM[Groq, then Gemini]
  S -- one review: summary + inline comments --> GH
  S -- store findings --> DB
  UI[React dashboard] -- REST, scoped to the user --> DB
```

1. **Webhook.** The signature is checked on the raw bytes before anything is parsed. The job is saved before the `202`, so an accepted job survives a restart.
2. **Claim.** A review is identified by `(repo, PR number, commit SHA)` with a unique index, so a commit is reviewed once.
3. **Freshness check.** If a newer commit was pushed while the job waited, the job stops: its line numbers would be wrong.
4. **Filter.** Lock files, build output, binaries and very large diffs are skipped.
5. **Context (public repositories only).** For each changed file the code around each change, the functions it calls, callers of functions it changes and the imports are picked out of the head file (`reviewer/context.js`, indentation-based, size-capped).
6. **Review.** One request per file. Quota is reserved first. The answer must match a Zod schema; a finding must sit on an added line and quote code that is there; low-confidence findings are dropped.
7. **Post and store.** The most severe findings are posted as one `COMMENT` review and saved without the code.

## Module boundaries

| Folder             | Job                                      | Only place that…         |
| ------------------ | ---------------------------------------- | ------------------------ |
| `webhook/`         | Verify and parse deliveries              | reads raw webhook bodies |
| `services/`        | Business logic joining the modules below |                          |
| `github/`          | GitHub API calls                         | uses Octokit             |
| `reviewer/`        | Prompt, providers, validation, ranking   | calls an LLM             |
| `store/`           | Persistence                              | uses Mongoose            |
| `queue/`           | Spacing, retries, backoff                |                          |
| `auth/`, `routes/` | Sign-in and the dashboard API            |                          |

## Data (MongoDB)

| Collection                | Holds                                                         | Expires                |
| ------------------------- | ------------------------------------------------------------- | ---------------------- |
| `reviews`                 | One per commit: status, files, findings embedded, vote counts | 90 days (configurable) |
| `reviewjobs`              | Accepted jobs not yet finished                                | 2 days                 |
| `usages`                  | Daily quota counters                                          | 7 days                 |
| `sessions`                | Hashed session id, encrypted GitHub token                     | with the session       |
| `installations`, `admins` | Install dates; who may see `/admin`                           | no                     |
| visit collections         | Website visit counts and log                                  | automatically          |

## Key decisions

| Decision                                | Why                                                                         |
| --------------------------------------- | --------------------------------------------------------------------------- |
| One file per LLM request                | Predictable token cost under a per-minute limit; one failure loses one file |
| The model does not return the file path | The code already knows it; one less thing to get wrong                      |
| Comments only on added lines            | GitHub rejects comments off the diff, and authors cannot act on old code    |
| Evidence is checked, then thrown away   | Removes invented findings without storing anyone's code                     |
| MongoDB as the job outbox               | Durable jobs without Redis, so still $0                                     |
| Quota check fails closed                | A broken counter must never mean unlimited use                              |
| Reads require a scope                   | `scopeFilter()` throws without one; outside the scope answers 404           |
| Config is read once and validated       | A wrong setting stops start-up instead of failing mid-review                |
