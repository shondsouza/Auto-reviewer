import OpenAI from 'openai';
import { llmOutputJsonSchema } from '../prompt.js';
import { toProviderError } from './errors.js';

// Reasoning tokens count towards Groq's 8,000 tokens/minute limit, and the
// free tier limits are tight, so cap the answer. 1500 is ample for <= 3 short comments.
const MAX_COMPLETION_TOKENS = 1500;

/**
 * Groq provider, via Groq's OpenAI-compatible API.
 * @param {{ apiKey: string, baseURL: string, model: string, timeoutMs: number }} options
 * @returns {import('./gemini.js').Provider}
 */
export function createGroqProvider({ apiKey, baseURL, model, timeoutMs }) {
  // maxRetries 0: retries and backoff live in one place (queue/), not hidden inside the SDK.
  const client = new OpenAI({ apiKey, baseURL, timeout: timeoutMs, maxRetries: 0 });

  return {
    name: 'groq',
    async review(messages) {
      try {
        // `include_reasoning` is Groq's own parameter, unknown to the OpenAI types.
        const params = {
          model,
          messages,
          temperature: 0.1,
          max_completion_tokens: MAX_COMPLETION_TOKENS,
          // Constrained decoding: the model cannot emit anything but this schema.
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'pr_review', strict: true, schema: llmOutputJsonSchema },
          },
          // Groq-specific parameters for gpt-oss models: little reasoning (it is a
          // bug-spotting task, and reasoning tokens eat the per-minute budget) and don't return it.
          reasoning_effort: 'low',
          include_reasoning: false,
        };
        const completion = await client.chat.completions.create(/** @type {any} */ (params));
        return completion.choices[0]?.message?.content ?? '';
      } catch (err) {
        throw toProviderError('groq', err);
      }
    },
  };
}
