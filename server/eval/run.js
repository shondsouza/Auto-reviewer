// Run the labelled cases through the real review pipeline and score the answers.
// Uses your real keys and free-tier quota (shared with the deployed bot).
//   npm run eval                          -> Groq (the primary provider)
//   npm run eval -- --provider gemini
//   npm run eval -- --only sql-injection,off-by-one
//   npm run eval -- --runs 3             -> mean and range over three runs
//   npm run eval -- --no-context         -> review the diffs without surrounding code
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { env } from '../src/config/env.js';
import { buildContext } from '../src/reviewer/context.js';
import { meetsConfidence } from '../src/reviewer/rank.js';
import { buildMessages } from '../src/reviewer/prompt.js';
import { createReviewer } from '../src/reviewer/reviewDiff.js';
import { createGeminiProvider } from '../src/reviewer/providers/gemini.js';
import { createGroqProvider } from '../src/reviewer/providers/groq.js';
import { loadCases } from './cases.js';
import { lostBugs, scoreResults, summariseRuns } from './score.js';

const { values } = parseArgs({
  options: {
    provider: { type: 'string', default: 'groq' },
    only: { type: 'string' },
    runs: { type: 'string', default: '1' },
    'no-context': { type: 'boolean', default: false },
  },
});
const common = { timeoutMs: env.LLM_TIMEOUT_MS };
const providers = {
  groq: () =>
    createGroqProvider({
      ...common,
      apiKey: env.GROQ_API_KEY,
      baseURL: env.GROQ_BASE_URL,
      model: env.GROQ_MODEL,
    }),
  gemini: () =>
    createGeminiProvider({ ...common, apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL }),
};
if (!providers[values.provider]) {
  console.error(`Unknown provider "${values.provider}". Use groq or gemini.`);
  process.exit(1);
}

const runs = Number(values.runs);
if (!Number.isInteger(runs) || runs < 1) {
  console.error('--runs must be a whole number, 1 or more.');
  process.exit(1);
}

const only = values.only?.split(',');
const contextChars = values['no-context'] ? 0 : env.MAX_CONTEXT_CHARS;
const cases = loadCases()
  .filter((c) => !only || only.includes(c.id))
  .map((c) =>
    c.source && contextChars
      ? {
          ...c,
          file: {
            ...c.file,
            context: buildContext(c.source.join('\n'), c.file, { maxChars: contextChars }),
          },
        }
      : c,
  );
if (cases.length === 0) {
  console.error('No matching cases.');
  process.exit(1);
}

// Every finding is collected (minConfidence "low"); the production filter is applied afterwards,
// so one run shows both what the model said and what would have been posted.
const review = createReviewer({
  providers: [providers[values.provider]()],
  maxCommentsPerFile: env.MAX_COMMENTS_PER_FILE,
  keepRejected: true,
  // Free tiers limit tokens per minute: space requests widely and wait out 429s.
  queueOptions: { maxAttempts: 5, baseDelayMs: 5000, minIntervalMs: 8000 },
});

async function runOnce(run) {
  const results = [];
  for (const c of cases) {
    const started = Date.now();
    const { comments, rejected = [], error } = await review(c.file);
    const chars = buildMessages(c.file, { maxComments: env.MAX_COMMENTS_PER_FILE }).reduce(
      (n, m) => n + m.content.length,
      0,
    );
    results.push({
      id: c.id,
      expected: c.expected,
      findings: comments,
      rejected,
      error,
      ms: Date.now() - started,
      estTokens: Math.ceil(chars / 3),
    });
    console.log(`${run}/${runs}\t${error ? 'ERROR' : `${comments.length} finding(s)`}\t${c.id}`);
  }
  return results;
}

const allRuns = [];
for (let run = 1; run <= runs; run++) allRuns.push(await runOnce(run));
const results = allRuns.flat();
const postedOnly = (list) =>
  list.map((r) => ({
    ...r,
    findings: r.findings.filter((f) => meetsConfidence(f, env.MIN_CONFIDENCE)),
  }));
const summary = summariseRuns(allRuns.map((list) => scoreResults(postedOnly(list))));

// Counts below pool every run; the headline numbers are per run, then averaged.
const posted = scoreResults(postedOnly(results));
const all = scoreResults(results);
const percent = (v) => (v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`);
const mean = (key) => Math.round(results.reduce((n, r) => n + r[key], 0) / results.length);

console.log(
  `\n${values.provider}, ${cases.length} cases x ${runs} run(s), ${posted.errored.length} errored`,
);
console.log(`As posted (confidence >= ${env.MIN_CONFIDENCE}):`);
const show = (row, format) =>
  row === null
    ? 'n/a'
    : runs === 1
      ? format(row.mean)
      : `${format(row.mean)} (${format(row.min)} to ${format(row.max)})`;
console.log(`  precision            ${show(summary.precision, percent)}`);
console.log(`  recall               ${show(summary.recall, percent)}`);
console.log(`  clean cases flagged  ${show(summary.cleanFalsePositiveRate, percent)}`);
console.log(`  category right       ${show(summary.categoryAccuracy, percent)}`);
console.log(`  findings per case    ${show(summary.findingsPerCase, (v) => v.toFixed(2))}`);
console.log('Precision by confidence (all findings):');
for (const [level, row] of Object.entries(all.byConfidence)) {
  console.log(`  ${level.padEnd(8)} ${row.correct}/${row.findings}`);
}
console.log('Recall by category:');
for (const [category, row] of Object.entries(posted.byCategory)) {
  console.log(`  ${category.padEnd(16)} ${row.found}/${row.expected}`);
}
console.log(`Mean time per case ${mean('ms')} ms (includes spacing), ~${mean('estTokens')} tokens`);
if (posted.missed.length) {
  console.log('Missed:', [...new Set(posted.missed.map((m) => m.id))].join(', '));
}
if (posted.falsePositives.length) {
  console.log('False positives:');
  for (const f of posted.falsePositives) console.log(`  ${f.id}:${f.line} ${f.message}`);
}

// "As posted" also removes findings under MIN_CONFIDENCE here, so count those as discarded too.
const discarded = results.map((r) => ({
  ...r,
  findings: r.findings.filter((f) => meetsConfidence(f, env.MIN_CONFIDENCE)),
  rejected: [
    ...r.rejected,
    ...r.findings
      .filter((f) => !meetsConfidence(f, env.MIN_CONFIDENCE))
      .map((f) => ({ ...f, reason: 'low_confidence' })),
  ],
}));
const reasons = {};
for (const f of discarded.flatMap((r) => r.rejected)) {
  reasons[f.reason] = (reasons[f.reason] ?? 0) + 1;
}
const lost = lostBugs(discarded);
console.log('Discarded by the filters:', Object.keys(reasons).length ? reasons : 'nothing');
console.log(`Labelled bugs lost to a filter: ${lost.length}`);
for (const f of lost) console.log(`  ${f.id}:${f.line} [${f.reason}] ${f.message}`);

const dir = new URL('./results/', import.meta.url);
mkdirSync(dir, { recursive: true });
const out = new URL(
  `${values.provider}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
  dir,
);
writeFileSync(
  out,
  `${JSON.stringify({ provider: values.provider, runs, summary, posted, all, lost, results }, null, 2)}\n`,
);
console.log(`\nSaved ${out.pathname}`);
