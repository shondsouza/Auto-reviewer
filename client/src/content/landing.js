/**
 * Copy and facts for the landing page. Everything here is real: review comments are quoted
 * word for word from the bot's review of the public sandbox PR, and every number is a project
 * fact with its source noted next to it. Update the numbers when the source changes.
 */

export const SANDBOX_PR = {
  repo: 'shondsouza/pr-sentinel-sandbox',
  number: 3,
  url: 'https://github.com/shondsouza/pr-sentinel-sandbox/pull/3',
};

/** Inline comments the bot posted on sandbox PR #3 (fetched from the GitHub API). */
export const PR3_COMMENTS = [
  {
    path: 'demo/userService.js',
    line: 7,
    severity: 'critical',
    category: 'security',
    message: 'User input is interpolated directly into SQL, allowing injection attacks.',
    suggestion:
      "Use parameterized queries, e.g., db.query('SELECT * FROM users WHERE name = ?', [name]);",
  },
  {
    path: 'demo/cart.js',
    line: 3,
    severity: 'critical',
    category: 'bug',
    message:
      'Loop uses `i <= items.length`, causing an out-of-bounds access on the last iteration.',
    suggestion: 'Change condition to `i < items.length`.',
  },
  {
    path: 'demo/fetchData.js',
    line: 5,
    severity: 'warning',
    category: 'error-handling',
    message: 'The catch block silently ignores errors, making failures invisible.',
    suggestion: 'log or rethrow the error, e.g., `catch (err) { console.error(err); throw err; }`',
  },
];

/**
 * Lines 5–8 of demo/userService.js as added in sandbox PR #3 (a new file, so every line is an
 * addition); line 7 is the one the bot commented on.
 */
export const USER_SERVICE_DIFF = [
  { n: 5, code: 'export async function findUser(name) {' },
  { n: 6, code: '  // Builds SQL from user input.' },
  { n: 7, code: "  return db.query(`SELECT * FROM users WHERE name = '${name}'`);", hit: true },
  { n: 8, code: '}' },
];

/**
 * Engineering facts, each from a real run on 2026-11-17:
 * - tests: server `vitest run --coverage` (441 tests, 97.35% statements) and client `vitest run`
 * - Lighthouse 12.8.2 on a local production build of "/", mobile preset: three runs scored
 *   95, 97 and 97 for performance (the lowest is shown), 100 for accessibility and best practices
 * - `npm audit --omit=dev` in server/ and client/: 0 vulnerabilities
 * Re-measure and update these when the code changes.
 */
export const ENGINEERING = {
  serverTests: 441,
  clientTests: 129,
  statementCoverage: '97.4%',
  lighthouse: { accessibility: 100, bestPractices: 100, performanceMobile: 95 },
  prodVulnerabilities: 0,
};

export const STEPS = [
  {
    title: 'Install the GitHub App',
    text: 'Pick only the repositories you want reviewed. There is nothing to configure.',
  },
  {
    title: 'Open a pull request',
    text: 'Each new commit is reviewed once. Drafts wait until they are marked ready.',
  },
  {
    title: 'Get focused comments',
    text: 'Up to five inline comments on the lines you added, each with a suggested fix. Usually within a few minutes.',
  },
];

export const FAQ = [
  {
    q: 'Is it free?',
    a: 'Yes. AutoReviewer is a free beta that runs on free tiers (Groq, Google Gemini, MongoDB Atlas, Render, Vercel). There is no billing and no card.',
  },
  {
    q: 'What code is sent to the LLM?',
    a: 'The path and diff of each reviewed file, plus some surrounding code from that file (such as the function around a change), one file per request. It goes to Groq; Google Gemini is the fallback for public repositories only. Private repositories go to Groq only.',
  },
  {
    q: 'Do you store my code?',
    a: 'No diffs or source files are stored. Each review keeps the repository, PR number and title, author, commit, file paths and the findings. Finding text is written by the model and can quote short pieces of code. Reviews are deleted after 90 days.',
  },
  {
    q: 'Which languages does it review?',
    a: 'Any text file in a diff; there is no per-language setup. Lock files, build output, binaries and very large diffs are skipped.',
  },
  {
    q: 'How do I stop it reviewing a PR?',
    a: 'Add the skip-autoreviewer label, or put [skip autoreviewer] in the PR title. Draft PRs and PRs opened by bots are skipped automatically; a draft is reviewed when it is marked ready.',
  },
  {
    q: 'How do I uninstall and delete my data?',
    a: 'Uninstall the App at github.com/settings/installations. Every stored review for that installation is deleted. Removing a single repository from the installation deletes that repository’s reviews.',
  },
  {
    q: 'What are the limits?',
    a: '10 files per day per installation, plus a shared daily budget across all users; at most 10 files per PR and 5 comments per review. When a limit is hit the bot posts one short notice and resumes at 00:00 UTC. This hosted copy is a small demo: to review more, self-host it with your own keys.',
  },
];
