// Load the labelled evaluation cases.
import { readFileSync, readdirSync } from 'node:fs';
import { z } from 'zod';
import { CATEGORIES } from '../src/config/constants.js';
import { parsePatch } from '../src/github/patch.js';

const caseSchema = z.object({
  id: z.string(),
  path: z.string(),
  description: z.string(),
  patch: z.array(z.string()), // one diff line per item, so the JSON stays readable
  // The whole file at the head commit, for cases that need code outside the diff.
  source: z.array(z.string()).optional(),
  // Empty = a clean change: any finding on it is a false positive.
  expected: z.array(
    z.object({ line: z.number().int(), categories: z.array(z.enum(CATEGORIES)).min(1) }),
  ),
});

const CASES_DIR = new URL('./cases/', import.meta.url);

/** Every case, sorted by id, with its patch turned into the FileDiff the reviewer takes. */
export function loadCases(dir = CASES_DIR) {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => {
      const data = caseSchema.parse(JSON.parse(readFileSync(new URL(name, dir), 'utf8')));
      const patch = data.patch.join('\n');
      const parsed = parsePatch(patch);
      const additions = parsed.addedLines.length;
      const deletions = parsed.lines.filter((l) => l.type === 'del').length;
      const file = { path: data.path, status: 'modified', additions, deletions, patch, ...parsed };
      return { ...data, file };
    });
}
