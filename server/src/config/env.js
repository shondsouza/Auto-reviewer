import { z } from 'zod';

// Numeric env vars arrive as strings; coerce, then bound them so a typo
// (e.g. MAX_DIFF_CHARS=0) fails at startup instead of misbehaving later.
const positiveInt = (fallback) => z.coerce.number().int().positive().default(fallback);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: positiveInt(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CLIENT_ORIGIN: z.url(),
  MONGODB_URI: z.string().min(1),

  GITHUB_APP_ID: z.string().min(1),
  // .env files cannot hold multi-line values portably, so accept "\n" escapes too.
  GITHUB_PRIVATE_KEY: z
    .string()
    .min(1)
    .transform((key) => key.replace(/\\n/g, '\n')),
  GITHUB_WEBHOOK_SECRET: z.string().min(1),

  // Model names are deliberately NOT defaulted: they change often and must be a conscious choice.
  GROQ_API_KEY: z.string().min(1),
  GROQ_BASE_URL: z.url().default('https://api.groq.com/openai/v1'),
  GROQ_MODEL: z.string().min(1),
  GEMINI_API_KEY: z.string().min(1),
  GEMINI_MODEL: z.string().min(1),

  MAX_DIFF_CHARS: positiveInt(6000),
  MAX_FILES_PER_PR: positiveInt(10),
  MAX_COMMENTS_PER_FILE: positiveInt(3),
  MAX_COMMENTS_PER_PR: positiveInt(5),
  LLM_TIMEOUT_MS: positiveInt(30000),
  LLM_MAX_ATTEMPTS: positiveInt(3),
  LLM_MIN_INTERVAL_MS: positiveInt(2000),
  GITHUB_TIMEOUT_MS: positiveInt(10000),
  // Must stay well under the store's 10-minute stale-claim window (one file can take ~5 min worst case).
  REVIEW_TIME_BUDGET_MS: z.coerce.number().int().positive().max(240000).default(240000),

  WEBHOOK_PROXY_URL: z.url().optional(),
});

/**
 * Validate raw environment variables against the Zod schema.
 * @param {Record<string, string|undefined>} source usually process.env
 * @returns {Readonly<z.infer<typeof schema>>} parsed, typed, frozen config
 * @throws {Error} listing every missing/invalid variable by name (never its value)
 */
export function parseEnv(source) {
  // A blank line like `WEBHOOK_PROXY_URL=` in .env means "not set", not "empty string".
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    // Only names and messages are printed: values may be secrets.
    const lines = result.error.issues.map(
      (issue) => `  - ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(
      `Invalid environment configuration:\n${lines.join('\n')}\nSee server/.env.example.`,
    );
  }
  return Object.freeze(result.data);
}

/** Config for this process. Importing this module fails fast if the environment is invalid. */
export const env = parseEnv(process.env);
