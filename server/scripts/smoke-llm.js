// Live check of the LLM providers with your real keys (uses a little free-tier quota).
//   npm run smoke:llm            -> full reviewDiff (Groq first, Gemini fallback)
//   npm run smoke:llm -- groq    -> Groq only, no fallback
//   npm run smoke:llm -- gemini  -> Gemini only, no fallback
import { env } from '../src/config/env.js';
import { parsePatch } from '../src/github/patch.js';
import { reviewDiff } from '../src/reviewer/index.js';
import { createReviewer } from '../src/reviewer/reviewDiff.js';
import { createGeminiProvider } from '../src/reviewer/providers/gemini.js';
import { createGroqProvider } from '../src/reviewer/providers/groq.js';

// Three deliberate problems: SQL injection (line 4), missing await (line 5), unhandled error (line 7).
const patch = `@@ -0,0 +1,9 @@
+import db from './db.js';
+
+export async function getUser(req, res) {
+  const rows = await db.query("SELECT * FROM users WHERE name = '" + req.query.name + "'");
+  db.audit.insert({ user: req.query.name });
+  res.json(rows[0]);
+  const profile = JSON.parse(req.body.profile);
+  res.json(profile);
+}`;
const file = {
  path: 'src/users.js',
  status: 'added',
  additions: 9,
  deletions: 0,
  patch,
  ...parsePatch(patch),
};

const providers = {
  groq: () =>
    createGroqProvider({
      apiKey: env.GROQ_API_KEY,
      baseURL: env.GROQ_BASE_URL,
      model: env.GROQ_MODEL,
      timeoutMs: env.LLM_TIMEOUT_MS,
    }),
  gemini: () =>
    createGeminiProvider({
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_MODEL,
      timeoutMs: env.LLM_TIMEOUT_MS,
    }),
};

const only = process.argv[2];
if (only && !providers[only]) {
  console.error(`Unknown provider "${only}". Use groq or gemini.`);
  process.exit(1);
}
const review = only
  ? createReviewer({
      providers: [providers[only]()],
      maxCommentsPerFile: env.MAX_COMMENTS_PER_FILE,
      queueOptions: { maxAttempts: 1 },
    })
  : reviewDiff;

const started = Date.now();
const result = await review(file);
console.log(JSON.stringify(result, null, 2));
console.log(
  `\n${result.error ? 'FAILED' : 'OK'} in ${Date.now() - started} ms, served by: ${result.provider ?? 'nobody'}`,
);
process.exit(result.error ? 1 : 0);
