// Run the labelled cases through the real review pipeline and score the answers.
// Uses your real keys and free-tier quota (shared with the deployed bot).
//   npm run eval                          -> Groq (the primary provider)
//   npm run eval -- --provider gemini
//   npm run eval -- --only sql-injection,off-by-one
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { env } from '../src/config/env.js';
import { meetsConfidence } from '../src/reviewer/rank.js';
import { buildMessages } from '../src/reviewer/prompt.js';
import { createReviewer } from '../src/reviewer/reviewDiff.js';
import { createGeminiProvider } from '../src/reviewer/providers/gemini.js';
import { createGroqProvider } from '../src/reviewer/providers/groq.js';
import { loadCases } from './cases.js';
import { scoreResults } from './score.js';

const { values } = parseArgs({
  options: { provider: { type: 'string', default: 'groq' }, only: { type: 'string' } },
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

const only = values.only?.split(',');
const cases = loadCases().filter((c) => !only || only.includes(c.id));
if (cases.length === 0) {
  console.error('No matching cases.');
  process.exit(1);
}

// Every finding is collected (minConfidence "low"); the production filter is applied afterwards,
// so one run shows both what the model said and what would have been posted.
const review = createReviewer({
  providers: [providers[values.provider]()],
  maxCommentsPerFile: env.MAX_COMMENTS_PER_FILE,
  // Free tiers limit tokens per minute: space requests widely and wait out 429s.
  queueOptions: { maxAttempts: 5, baseDelayMs: 5000, minIntervalMs: 8000 },
});

const results = [];
for (const c of cases) {
  const started = Date.now();
  const { comments, error } = await review(c.file);
  const chars = buildMessages(c.file, { maxComments: env.MAX_COMMENTS_PER_FILE }).reduce(
    (n, m) => n + m.content.length,
    0,
  );
  results.push({
    id: c.id,
    expected: c.expected,
    findings: comments,
    error,
    ms: Date.now() - started,
    estTokens: Math.ceil(chars / 3),
  });
  console.log(`${error ? 'ERROR' : `${comments.length} finding(s)`}\t${c.id}`);
}

const posted = scoreResults(
  results.map((r) => ({
    ...r,
    findings: r.findings.filter((f) => meetsConfidence(f, env.MIN_CONFIDENCE)),
  })),
);
const all = scoreResults(results);
const percent = (v) => (v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`);
const mean = (key) => Math.round(results.reduce((n, r) => n + r[key], 0) / results.length);

console.log(`\n${values.provider}, ${posted.cases} cases scored, ${posted.errored.length} errored`);
console.log(`As posted (confidence >= ${env.MIN_CONFIDENCE}):`);
console.log(`  precision            ${percent(posted.precision)}`);
console.log(`  recall               ${percent(posted.recall)}`);
console.log(`  clean cases flagged  ${percent(posted.cleanFalsePositiveRate)}`);
console.log(`  category right       ${percent(posted.categoryAccuracy)}`);
console.log(`  findings per case    ${posted.findingsPerCase?.toFixed(2) ?? 'n/a'}`);
console.log('Precision by confidence (all findings):');
for (const [level, row] of Object.entries(all.byConfidence)) {
  console.log(`  ${level.padEnd(8)} ${row.correct}/${row.findings}`);
}
console.log('Recall by category:');
for (const [category, row] of Object.entries(posted.byCategory)) {
  console.log(`  ${category.padEnd(16)} ${row.found}/${row.expected}`);
}
console.log(`Mean time per case ${mean('ms')} ms (includes spacing), ~${mean('estTokens')} tokens`);
if (posted.missed.length) console.log('Missed:', posted.missed.map((m) => m.id).join(', '));
if (posted.falsePositives.length) {
  console.log('False positives:');
  for (const f of posted.falsePositives) console.log(`  ${f.id}:${f.line} ${f.message}`);
}

const dir = new URL('./results/', import.meta.url);
mkdirSync(dir, { recursive: true });
const out = new URL(
  `${values.provider}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
  dir,
);
writeFileSync(
  out,
  `${JSON.stringify({ provider: values.provider, posted, all, results }, null, 2)}\n`,
);
console.log(`\nSaved ${out.pathname}`);
