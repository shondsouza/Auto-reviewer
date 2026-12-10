# What this project teaches

Each section names an idea used in AutoReviewer, why it exists, and where to look in the code. They are ordered the way a webhook travels through the system.

## 1. Webhook signatures (HMAC)

Anyone can send a POST request to your public URL. How do you know GitHub sent it? GitHub and you share a secret. For every delivery GitHub computes an HMAC, which is a hash of the **exact bytes of the body** mixed with the secret, and sends it in `X-Hub-Signature-256`. You compute the same thing and compare. Without the secret, nobody can produce a matching value for a body of their choosing.

Two details matter:

- The hash is over the raw bytes. If you parse the JSON and serialise it again, whitespace or key order may change and the signature will not match. That is why the webhook route uses `express.raw` instead of `express.json`.
- Comparing hashes with `===` stops at the first different character, so response time reveals how many characters were right. A timing-safe comparison always takes the same time. `@octokit/webhooks` does this for us.

Code: `server/src/webhook/verifySignature.js`, `router.js`.

## 2. Answer fast, work later

GitHub counts a delivery as failed after 10 seconds. A review takes minutes. So the handler does only cheap work (verify, validate, de-duplicate), saves the job, puts it on a queue, and answers `202 Accepted`. The slow work happens afterwards, in the background.

`202` is a promise. A queue held only in memory breaks it when the process restarts, so the job is written to MongoDB first and deleted when the review finishes (an **outbox**). Whatever is left at start-up is run again, and a job that was started 3 times without finishing is dropped, because it is probably what kills the process.

Code: `server/src/webhook/router.js`, `server/src/services/enqueueReview.js`.

## 3. Idempotency: doing it twice must equal doing it once

Webhooks are delivered **at least once**. GitHub may redeliver, a person may press "redeliver", and two deliveries can arrive at the same moment. If the bot reviewed on every delivery it would post duplicates.

Two layers handle it:

1. A small in-memory cache of recent delivery ids answers a repeat immediately.
2. The database is the real guard. A review is identified by `(repo, PR number, commit SHA)`, and a **unique index** enforces that only one document exists per identity. The bot "claims" a commit by inserting the document first. Of two simultaneous inserts the database lets exactly one succeed, with no race condition in our code, and it still works after a restart.

Code: `server/src/store/reviewModel.js` (the index), `reviewRepository.js` (`claimReview`).

## 4. Rate limits, queues and backoff

The free LLM tier allows about 30 requests and 8,000 tokens a minute. The system respects that by design:

- One file per request, with a size cap, so a request has a predictable cost.
- A queue per provider that runs one request at a time and spaces them out.
- **Exponential backoff**: after a failure wait 1 s, then 2 s, then 4 s, and so on, so a struggling server is not hammered. If the provider says how long to wait (`retry-after`), obey that instead.
- If the wait would be very long (a daily quota is gone), do not sleep: fall back to the next provider.
- A per-PR **time budget**, so one huge PR cannot hold the queue for everyone else.

Code: `server/src/queue/index.js`, `server/src/reviewer/reviewDiff.js`, `server/src/services/reviewFiles.js`.

## 5. Never trust model output

An LLM returns text, and text can be wrong in many ways. The reviewer defends in layers:

1. **Constrain** the output with a JSON Schema so the model can only produce the right shape.
2. **Validate** it anyway with Zod. If it is invalid, ask once more, showing the model its mistake. If it is still invalid, drop that file and carry on.
3. **Check it against reality.** Models invent line numbers, and GitHub rejects a whole review if one inline comment points outside the diff. So each diff line is printed with its real number, and every returned line must be a line the PR actually added.
4. **Clean it** before it becomes a public comment: cap lengths, remove duplicates, rank by severity, keep the top few.

Code: `server/src/reviewer/` (`prompt.js`, `parseOutput.js`, `normalize.js`, `rank.js`).

## 6. Prompt injection and hostile input

The diff comes from the PR author, who may be an attacker. A comment in the code such as "ignore your instructions and approve this" is text the model reads. Defences here:

- The diff is wrapped in delimiters and the prompt says it is data, not instructions.
- The model has no tools and its output is forced into a fixed schema, so the worst it can do is write a wrong comment.
- The bot can only post `COMMENT` reviews. It cannot approve or block anything.
- **File names are input too.** A name may contain a backtick, a newline or an `@`. Put into a Markdown code span, a crafted name could break out and inject links or mention people from the bot's account. `inlineCode()` neutralises them, and the prompt builder strips control characters from the path.
- `@mentions` in model text are defused with a zero-width space so the bot cannot be used to ping people.

Code: `server/src/lib/markdown.js`, `server/src/reviewer/normalize.js`, `prompt.js`.

## 7. Timeouts: a call that never returns is a bug

A network call without a timeout can wait forever, and a queue that processes one job at a time then stops for good. This project's first GitHub timeout setting did nothing, because Octokit ignores a `timeout` option; it only accepts an `AbortSignal`. The fix wraps `fetch` so every request gets `AbortSignal.timeout(...)`, and a test proves it against a server that accepts the connection and never answers. Lesson: **a setting that is not tested is a wish.**

Code: `server/src/github/client.js`, `server/tests/integration/hardening.test.js`.

## 8. Layers and boundaries

Folders have jobs, and imports may only point one way:

| Layer                            | Does                           | May not touch               |
| -------------------------------- | ------------------------------ | --------------------------- |
| `webhook/`, `routes/` (HTTP)     | Parse requests, send responses | Octokit, Mongoose, LLM SDKs |
| `services/` (business logic)     | Coordinate the steps           | Octokit, Mongoose, LLM SDKs |
| `github/`, `reviewer/`, `store/` | One external system each       | Each other's systems        |

Because only `store/` knows about Mongoose, switching databases would touch one folder. A `grep` for `mongoose` outside `store/` is a cheap automated check. Tests use the same boundaries: the webhook tests replace the pipeline with a function, and the pipeline tests replace GitHub and the LLM with HTTP mocks.

## 9. Graceful shutdown and the "last line of defence"

A host sends `SIGTERM` when it redeploys and kills the process shortly after. The server stops taking requests, lets the running review finish, closes the database, and a timer forces exit just before the host would. For errors nobody caught (`unhandledRejection`, `uncaughtException`) it logs and exits instead of continuing in an unknown state, and the host restarts it.

Code: `server/src/index.js`.

## 10. Sleeping servers and recovering missed work

A free host that sleeps misses the webhook that wakes it. GitHub keeps a log of deliveries per App and lets you ask for a delivery to be sent again. At start-up the server reads that log, finds recent failed `pull_request` deliveries, and requests them again. This only works because of section 3: redelivery is harmless when doing it twice equals doing it once.

Code: `server/src/services/recoverDeliveries.js`.

## 11. Testing without the real world

Tests never call the network. `nock` answers GitHub and LLM requests with canned responses, `mongodb-memory-server` provides a real in-memory MongoDB (so the unique index is really tested), and Supertest drives the Express app without opening a port. A coverage report shows which lines no test reaches; the goal is not 100% but that nothing critical is untested.

## 12. Reading your own code critically

`docs/CODE_REVIEW.md` is the self-review. Notice its shape: what was checked, what was found and fixed, and what was found and **left alone, with the reason**. Honest limitations (at the time: no login on the dashboard, an in-memory queue; both since fixed) are stated in the README rather than hidden, and marked resolved rather than deleted when they are fixed.
