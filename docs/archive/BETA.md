# AutoReviewer beta

AutoReviewer is a GitHub App that reviews your pull requests with a free LLM and leaves inline comments on real problems (bugs, security issues, missing error handling, logic errors; never style). The hosted instance is a **small free demo**: it runs on free tiers, so a team would reach its daily limits quickly. For real use, [self-host it](../README.md#self-host) with your own keys.

## Install

1. Open https://github.com/apps/autoreviewer-app/installations/new
2. Choose an account and **only the repositories you want reviewed**.
3. Open a pull request. A review appears within a few minutes (the first one after a quiet period can take about a minute).
4. See your reviews at https://autoreviewerapp-mu.vercel.app/dashboard (Sign in with GitHub). A live demo with public data is at https://autoreviewerapp-mu.vercel.app/demo.

## What it does and does not do

- Posts one `COMMENT` review per commit: a summary plus up to five inline comments on lines the PR added.
- Never approves, never requests changes, never blocks a merge.
- Comments are AI-generated and can be wrong. Treat them as a second pair of eyes.

## Cost

Free. There is no billing and no card.

## Limits

- 10 files per day per installation, and a shared daily budget across all users. When a limit is hit, the bot posts one short notice per PR per day and resumes at 00:00 UTC.
- At most 10 files per PR; lock files, build output and binaries are skipped.
- Draft PRs and PRs opened by bots are skipped (a draft is reviewed when marked ready).

## Privacy summary

- The path and diff of each reviewed file, plus some surrounding code from that file, are sent to Groq (and to Google Gemini as a fallback for public repositories only).
- Private repositories go to Groq only by default.
- No diffs or source files are stored. Reviews (repository, PR, file paths, findings) are kept 90 days.
- Full details: https://autoreviewerapp-mu.vercel.app/privacy

## Opt out

- Per PR: add the `skip-autoreviewer` label or put `[skip autoreviewer]` in the title (the older `skip-sentinel` forms still work).
- Per repository: remove it in the App's installation settings.

## Uninstall

Uninstall the App from https://github.com/settings/installations. Your stored reviews for that installation are deleted automatically.

## Report a problem

Open an issue: https://github.com/shondsouza/Auto-reviewer/issues/new/choose. Use "Bad review comment" for a wrong or unhelpful comment. You can also react 👎 on the comment itself; those counts are collected when the PR closes. Do not paste private code into a public issue.

## GitHub App public description (paste into the App settings)

> AutoReviewer reviews your pull requests with a free LLM and comments on real problems: bugs, security issues, missing error handling and logic errors. It never comments on style, never approves or blocks a PR, and only comments on lines the PR added. Free beta with daily limits. Private repositories are sent to Groq only. No code is stored; reviews are deleted after 90 days or when you uninstall. Skip a PR with the `skip-autoreviewer` label.
