import { llmOutputSchema } from './prompt.js';

/** @typedef {import('zod').infer<typeof llmOutputSchema>['comments']} RawComments */

/**
 * Parse and validate raw model text. Tolerates a Markdown code fence around the JSON,
 * which models add even when told not to.
 * @param {string} raw
 * @returns {{ ok: boolean, comments?: RawComments, problem?: string }}
 */
export function parseLlmOutput(raw) {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    // The parser's own message quotes a snippet of the model's text, which may quote code: keep it out of logs.
    return { ok: false, problem: 'not valid JSON' };
  }
  const result = llmOutputSchema.safeParse(json);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
    return {
      ok: false,
      problem: `JSON does not match the schema: ${issues.slice(0, 5).join('; ')}`,
    };
  }
  return { ok: true, comments: result.data.comments };
}
