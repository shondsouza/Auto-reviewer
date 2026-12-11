# Contributing

Set up with the steps in [Run it locally](README.md#run-it-locally).

Before opening a pull request, run:

```bash
npm run check    # lint, formatting, type check, tests, client build
```

- Tests never touch the network: GitHub and the LLMs are mocked with `nock`, the database is `mongodb-memory-server`.
- Add or update tests with the code. Do not weaken a test to make it pass.
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `docs:`).

## Changing how reviews work

A change to the prompt, context, model or filtering needs eval numbers from before and after in the pull request:

```bash
npm --prefix server run eval -- --runs 3
```

## Adding an eval case

Add one JSON file to `server/eval/cases/`: `id`, `path`, `description`, `patch` (one diff line per item), `expected` (`[]` for a clean change) and, if the answer depends on code outside the diff, `source` (the whole file, one line per item). Use only code you wrote or are licensed to include, and never a real secret.
