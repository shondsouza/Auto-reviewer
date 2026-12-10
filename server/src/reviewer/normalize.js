import { meetsConfidence, rankComments } from './rank.js';

const MAX_MESSAGE_CHARS = 600;
const MAX_SUGGESTION_CHARS = 1000;

/**
 * Model text ends up in a public PR comment: cap its length and defuse @mentions
 * (a zero-width space stops GitHub notifying people) so the bot cannot be used to ping users.
 */
function clean(text, max) {
  const trimmed = text.trim().replace(/@(?=[\w-])/g, '@\u200b');
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

/**
 * Turn validated model output into final comments for one file.
 * Drops comments whose line is not an added line in the diff (models hallucinate line
 * numbers, and GitHub rejects the whole review if one inline comment is off the diff),
 * drops findings the model is less sure of than `minConfidence`, removes duplicates, then keeps
 * the most severe `limit`.
 * @param {{ line: number, severity: string, category: string, confidence: string, message: string, suggestion: string }[]} raw
 * @param {{ path: string, addedLines: number[], limit: number, minConfidence?: 'high'|'medium'|'low' }} context
 * @returns {{ comments: import('./index.js').ReviewComment[], dropped: number, unsure: number }}
 */
export function normalizeComments(raw, { path, addedLines, limit, minConfidence = 'low' }) {
  const added = new Set(addedLines);
  const seen = new Set();
  const valid = [];
  let unsure = 0;

  for (const c of raw) {
    const message = clean(c.message, MAX_MESSAGE_CHARS);
    const key = `${c.line}|${c.category}|${message}`;
    if (!added.has(c.line) || !message || seen.has(key)) continue;
    if (!meetsConfidence(c, minConfidence)) {
      unsure += 1;
      continue;
    }
    seen.add(key);
    const suggestion = clean(c.suggestion, MAX_SUGGESTION_CHARS);
    valid.push({
      path,
      line: c.line,
      severity: c.severity,
      category: c.category,
      ...(c.confidence && { confidence: c.confidence }),
      message,
      ...(suggestion && { suggestion }),
    });
  }

  return {
    comments: rankComments(valid, limit),
    dropped: raw.length - valid.length - unsure,
    unsure,
  };
}
