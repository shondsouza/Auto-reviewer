// Opens three PRs in the sandbox repository with the gh CLI (no browser) and waits up to 5 minutes:
//   1. normal PR           -> expect a bot review whose comments end with the 👍/👎 line
//   2. draft PR            -> expect no review
//   3. "[skip sentinel]" PR -> expect no review
// Writes the outcome to e2e/.auth/prs.json (git-ignored) for the Playwright dashboard check.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const REPO = process.env.E2E_SANDBOX_REPO ?? 'shondsouza/pr-sentinel-sandbox';
const WAIT_MS = 5 * 60_000;
const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', ...opts }).trim();
const gh = (...args) => sh('gh', args);

const dir = mkdtempSync(join(tmpdir(), 'e2e-sandbox-'));
gh('repo', 'clone', REPO, dir);
const git = (...a) => sh('git', a, { cwd: dir });

const BUG = (
  n,
) => `// e2e probe ${stamp}-${n}: deliberately flawed code so the reviewer has something to find.
const db = require('./db');

function getUser(req, res) {
  const rows = db.query("SELECT * FROM users WHERE id = '" + req.query.id + "'");
  res.send(rows[0].email.toLowerCase());
}

async function loadConfig(path) {
  const text = await require('fs').promises.readFile(path, 'utf8');
  return JSON.parse(text).settings.timeout;
}

module.exports = { getUser, loadConfig };
`;

const base = git('rev-parse', '--abbrev-ref', 'HEAD');
const cases = [
  { key: 'normal', title: `E2E normal PR ${stamp}`, draft: false },
  { key: 'draft', title: `E2E draft PR ${stamp}`, draft: true },
  { key: 'skip', title: `[skip sentinel] E2E skip PR ${stamp}`, draft: false },
];
const out = { repo: REPO, stamp, prs: {} };

for (const [i, c] of cases.entries()) {
  const branch = `e2e/${stamp}-${c.key}`;
  git('checkout', '-q', '-b', branch, base);
  mkdirSync(join(dir, 'demo'), { recursive: true });
  writeFileSync(join(dir, 'demo', `e2e-${stamp}-${c.key}.js`), BUG(c.key));
  git('add', '-A');
  git('commit', '-q', '-m', c.title);
  git('push', '-q', 'origin', branch);
  const args = [
    'pr',
    'create',
    '-R',
    REPO,
    '--head',
    branch,
    '--base',
    base,
    '--title',
    c.title,
    '--body',
    'Automated e2e probe. Safe to close.',
  ];
  if (c.draft) args.push('--draft');
  const url = gh(...args);
  out.prs[c.key] = { number: Number(url.split('/').pop()), url, branch, title: c.title };
  git('checkout', '-q', base);
  console.log(`opened ${c.key}: ${url}`);
  if (i < cases.length - 1) await new Promise((r) => setTimeout(r, 3000));
}

const botReviews = (n) => {
  const all = JSON.parse(gh('api', `repos/${REPO}/pulls/${n}/reviews`, '--paginate'));
  return all.filter((r) => r.user?.type === 'Bot');
};
const botComments = (n) =>
  JSON.parse(gh('api', `repos/${REPO}/pulls/${n}/comments`, '--paginate')).filter(
    (c) => c.user?.type === 'Bot',
  );

console.log('waiting for the normal review (up to 5 minutes)…');
const start = Date.now();
let normal = [];
while (Date.now() - start < WAIT_MS) {
  normal = botReviews(out.prs.normal.number);
  if (normal.length) break;
  await new Promise((r) => setTimeout(r, 15_000));
}
// Give the draft and skip PRs the same remaining window to (wrongly) get a review.
const grace = 45_000;
if (normal.length) await new Promise((r) => setTimeout(r, grace));

const comments = botComments(out.prs.normal.number);
out.waitedSeconds = Math.round((Date.now() - start) / 1000);
out.results = {
  normalReviewed: normal.length > 0,
  normalInlineComments: comments.length,
  normalAllCommentsHaveFeedbackLine:
    comments.length > 0 && comments.every((c) => /👍/.test(c.body) && /👎/.test(c.body)),
  draftReviews: botReviews(out.prs.draft.number).length,
  draftComments: botComments(out.prs.draft.number).length,
  skipReviews: botReviews(out.prs.skip.number).length,
  skipComments: botComments(out.prs.skip.number).length,
};
mkdirSync(new URL('./.auth/', import.meta.url), { recursive: true });
writeFileSync(new URL('./.auth/prs.json', import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out.results, null, 2));
