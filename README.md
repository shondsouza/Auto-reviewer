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
npm run dev:client    # http://localhost:5173
npm test              # server tests (client tests arrive in Phase 7)
```
