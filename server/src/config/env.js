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
  // Findings the model is less sure of than this are dropped before posting.
  MIN_CONFIDENCE: z.enum(['high', 'medium', 'low']).default('medium'),
  // Characters of surrounding code sent with each diff (about 3 per token). 0 turns it off.
  MAX_CONTEXT_CHARS: z.coerce.number().int().min(0).default(4500),
  LLM_TIMEOUT_MS: positiveInt(30000),
  LLM_MAX_ATTEMPTS: positiveInt(3),
  LLM_MIN_INTERVAL_MS: positiveInt(2000),
  GITHUB_TIMEOUT_MS: positiveInt(10000),
  // Must stay well under the store's 10-minute stale-claim window (one file can take ~5 min worst case).
  REVIEW_TIME_BUDGET_MS: z.coerce.number().int().positive().max(240000).default(240000),

  WEBHOOK_PROXY_URL: z.url().optional(),

  // Login (GitHub App user authorization). All three are optional: when any is missing,
  // login is switched off and the API serves the public demo repositories only. That way a
  // deploy that lands before the secrets are set cannot crash the server.
  GITHUB_CLIENT_ID: z.string().min(1).optional(),
  GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
  SESSION_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),
  // Repositories (owner/name, comma-separated) whose reviews logged-out visitors may see.
  PUBLIC_DEMO_REPOS: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  // How many proxies sit in front of this server. 1 = Render only. Behind the Vercel proxy
  // it may need to be 2 so the rate limiter sees the visitor, not Vercel (verify before changing).
  TRUST_PROXY_HOPS: positiveInt(1),

  // Privacy. Private repositories are reviewed by Groq only unless this is "true"; Gemini's free
  // tier may use prompts to improve Google's products, so sending private code there is opt-in.
  ALLOW_GEMINI_FOR_PRIVATE_REPOS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  // Quota protection (UTC day). The binding Groq limit is tokens per day (200k on the free tier),
  // so the global cap is in estimated tokens; the per-installation cap is in files.
  DAILY_FILES_PER_INSTALLATION: positiveInt(10),
  DAILY_GROQ_TOKENS: positiveInt(180000),
  // Kill switch: pull_request deliveries are answered "ignored" and nothing is reviewed.
  REVIEWS_PAUSED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  // Reviews are deleted this many days after they were created.
  REVIEW_RETENTION_DAYS: positiveInt(90),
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

/** True when login can work: the GitHub App's OAuth credentials and a session secret are all set. */
export const authEnabled = Boolean(
  env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.SESSION_SECRET,
);
