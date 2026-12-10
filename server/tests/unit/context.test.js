import { describe, expect, it } from 'vitest';
import { parsePatch } from '../../src/github/patch.js';
import { buildContext } from '../../src/reviewer/context.js';

const source = `import { db } from './db.js';

async function getUser(id) {
  return db.users.findById(id);
}

function unrelated() {
  return 1;
}

export function greeting(id) {
  const prefix = 'Hello ';
  const user = getUser(id);
  return prefix + user.name;
}
`;
// Line 13 is the added one; 12 and 14 are the diff's own context.
const diff = parsePatch(
  "@@ -12,2 +12,3 @@\n   const prefix = 'Hello ';\n+  const user = getUser(id);\n   return prefix + user.name;",
);
const numbers = (context) => context.map((l) => l.line);

describe('buildContext', () => {
  it('gives the enclosing function, the called function and the imports, not the diff itself', () => {
    expect(numbers(buildContext(source, diff, { maxChars: 1000 }))).toEqual([1, 3, 4, 5, 11, 15]);
  });

  it('shows callers of a function whose definition line changed', () => {
    const changed = parsePatch(
      '@@ -7,1 +7,1 @@\n-function unrelated(a) {\n+function unrelated() {',
    );
    const text = `${source}unrelated();\n`;
    expect(numbers(buildContext(text, changed, { maxChars: 1000 }))).toContain(16);
  });

  it('stays within the budget, filling the enclosing block first', () => {
    const context = buildContext(source, diff, { maxChars: 50 });
    expect(numbers(context)).toEqual([11, 15]);
    expect(buildContext(source, diff, { maxChars: 0 })).toEqual([]);
  });
});
