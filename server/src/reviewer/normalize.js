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

// Wording that admits a guess. Such a finding is never ranked as certain.
const HEDGE =
  /\b(may|might|possibly|potentially|perhaps)\b|\bif\b[^.]*\b(null|undefined|missing)\b/i;

const EVIDENCE_REACH = 2; // the quoted code may sit this many lines from the reported one

const squash = (text) => text.replace(/\s+/g, '');

/** Whether the code the model quotes really is among the added lines near the reported one. */
function isQuoted(evidence, line, addedCode) {
  // Models sometimes copy the prompt's "12 | +" prefix along with the code.
  const quote = squash(evidence.replace(/^\s*(\d+\s*\|\s*)?\+?/gm, ''));
  if (quote.length < 3) return false; // a lone bracket or semicolon proves nothing
  const nearby = [];
  for (let n = line - EVIDENCE_REACH; n <= line + EVIDENCE_REACH; n++) {
    nearby.push(squash(addedCode.get(n) ?? ''));
  }
  return nearby.join('').includes(quote);
}

/**
 * Turn validated model output into final comments for one file.
 * Drops comments whose line is not an added line in the diff (models hallucinate line
 * numbers, and GitHub rejects the whole review if one inline comment is off the diff),
 * drops findings whose quoted evidence is not in the added code (when `addedCode` is given),
 * caps hedged findings at medium confidence, drops findings the model is less sure of than `minConfidence`, removes duplicates, then keeps
 * the most severe `limit`.
 * @param {{ line: number, severity: string, category: string, confidence: string, message: string, evidence?: string, suggestion: string }[]} raw
 * @param {{ path: string, addedLines: number[], limit: number, minConfidence?: 'high'|'medium'|'low',
 *   addedCode?: Map<number, string> }} context `addedCode` maps each added line number to its text
 * @returns {{ comments: any[], rejected: any[], dropped: number, unsure: number }}
 */
export function normalizeComments(
  raw,
  { path, addedLines, limit, minConfidence = 'low', addedCode },
) {
  const added = new Set(addedLines);
  const seen = new Set();
  const valid = [];
  const rejected = [];
  let unsure = 0;
  const reject = (c, reason) => {
    const { line, category, confidence, message, evidence } = c;
    rejected.push({ line, category, confidence, message, evidence, reason });
  };

  for (const c of raw) {
    const message = clean(c.message, MAX_MESSAGE_CHARS);
    const key = `${c.line}|${c.category}|${message}`;
    if (!added.has(c.line) || !message || seen.has(key)) {
      reject(c, !added.has(c.line) ? 'not_an_added_line' : !message ? 'empty' : 'duplicate');
      continue;
    }
    if (addedCode && !isQuoted(c.evidence ?? '', c.line, addedCode)) {
      reject(c, 'evidence_not_found');
      continue;
    }
    const confidence = c.confidence === 'high' && HEDGE.test(message) ? 'medium' : c.confidence;
    if (!meetsConfidence({ confidence }, minConfidence)) {
      unsure += 1;
      reject(c, 'low_confidence');
      continue;
    }
    seen.add(key);
    const suggestion = clean(c.suggestion, MAX_SUGGESTION_CHARS);
    valid.push({
      path,
      line: c.line,
      severity: c.severity,
      category: c.category,
      ...(confidence && { confidence }),
      message,
      ...(suggestion && { suggestion }),
    });
  }

  const comments = rankComments(valid, valid.length);
  for (const c of comments.slice(limit)) rejected.push({ ...c, reason: 'over_the_limit' });

  return {
    comments: comments.slice(0, limit),
    rejected,
    dropped: raw.length - valid.length - unsure,
    unsure,
  };
}
