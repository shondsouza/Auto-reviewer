import pino from 'pino';
import { env } from './env.js';

/**
 * Structured pino logger. Secrets are redacted by path so an accidental
 * `logger.info({ req })` or `logger.error({ err })` cannot leak credentials.
 * Pretty-printing is development-only; production emits JSON for log aggregators.
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-hub-signature-256"]',
      '*.authorization',
      // Octokit errors carry the failed request; its token is already masked, this is a second lock.
      'err.request.headers.authorization',
      'err.response.headers["set-cookie"]',
      '*.apiKey',
      '*.privateKey',
      '*.GITHUB_PRIVATE_KEY',
      '*.GROQ_API_KEY',
      '*.GEMINI_API_KEY',
      '*.GITHUB_WEBHOOK_SECRET',
      '*.MONGODB_URI',
    ],
    censor: '[redacted]',
  },
  ...(env.NODE_ENV === 'development' && {
    transport: { target: 'pino-pretty', options: { colorize: true } },
  }),
});
