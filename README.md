# pr-sentinel

AI pull request review bot: a GitHub App that reviews PRs with a free LLM and shows results in a MERN dashboard.

> Work in progress. The full README (architecture, engineering decisions, demo) is written in Phase 9. Design: [docs/PLAN.md](docs/PLAN.md).

## Cost: $0

Hard rule for this project: every service below is on a free plan that needs **no credit card and no billing account**.

| Service                                                  | Used for                            | Free-tier limits that matter                                                                                                                  |
| -------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [Groq](https://console.groq.com)                         | Primary LLM (`openai/gpt-oss-120b`) | 30 requests/min, 8,000 tokens/min, 1,000 requests/day, 200,000 tokens/day (verified on Groq's rate-limits page, Nov 2026)                     |
| [Google AI Studio (Gemini)](https://aistudio.google.com) | Fallback LLM                        | Quota varies by model and changes often; check your own at aistudio.google.com/rate-limit. **Never attach a billing account** to the project. |
| [MongoDB Atlas M0](https://www.mongodb.com/atlas)        | Database                            | 512 MB storage, shared CPU/RAM                                                                                                                |
| [Render](https://render.com) free web service            | Backend hosting                     | Sleeps after 15 min idle (cold start of about a minute); 750 instance hours/month                                                             |
| [Vercel Hobby](https://vercel.com)                       | Frontend hosting                    | Free for personal, non-commercial use                                                                                                         |
| [smee.io](https://smee.io)                               | Local webhook forwarding            | Free, no account                                                                                                                              |
| GitHub App                                               | PR integration                      | Free; GitHub REST API limit 5,000 requests/hour per installation                                                                              |

Limits are copied from each provider's docs at the time of writing and are re-checked in Phase 9.

## Local setup (Phase 1)

```bash
npm run install:all
cp server/.env.example server/.env     # fill in values, see docs/PLAN.md section 7
cp client/.env.example client/.env
npm run dev:server    # http://localhost:3000/health
npm run dev:client    # http://localhost:5173 (the dashboard)
npm test              # server tests (client tests arrive in Phase 7)
```

## Run the full loop locally (smee.io + a test repo)

Needs the one-time setup in `docs/PLAN.md` section 7 (GitHub App, smee channel, Atlas, API keys) written into `server/.env`.

```bash
npm run dev:server            # terminal 1: http://localhost:3000
npm run smee                  # terminal 2: forwards smee.io -> localhost:3000/webhooks/github
npm --prefix server run smoke:llm -- groq     # optional: verify each LLM key first
npm --prefix server run smoke:llm -- gemini
```

Then install the GitHub App on a **public throwaway repo**, push a branch with a few of the files from `demo/` (added in Phase 9) and open a pull request. The bot reviews it within a minute or two.

## Dashboard

`client/` is a React + Vite + Tailwind app that reads the server's read-only API (`GET /api/reviews`, `/api/reviews/:id`, `/api/stats`). It shows totals, reviews per day, issues by severity and category, and a filterable review history with a per-review detail page. Filters and the page number live in the URL, so a filtered view can be shared. It follows your OS light/dark setting.

The API has no login yet (DLC 1), so install the GitHub App only on repositories whose review results you are happy to expose.
