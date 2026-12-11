// Pick the code around a diff that helps judge it: pure text work, no parser and no network.
// It relies on indentation, which holds for formatted JS/TS, Python, Go, Java and similar.

const DEFINITION =
  /\b(function|class|def|func|fn|interface|struct|impl)\b|=>\s*[({]?\s*$|^\s*(?:(?:public|private|protected|static|async)\s+)*[\w$]+\s*\([^;]*\)\s*(?::\s*[^={]+)?\{\s*$/;
const IMPORT =
  /^\s*(import\s|from\s+\S+\s+import\s|(const|let|var)\s.+=\s*require\(|#include\s|use\s)/;
const CLOSER = /^\s*([}\])]|end\b)/;
const WINDOW = 15; // lines either side of a change when its enclosing block is too big
const MAX_BLOCK_LINES = 80;
// Words followed by "(" that are never a function defined in the file.
const NOT_CALLS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'await']);

const indentOf = (line) => line.length - line.trimStart().length;
const isBlank = (line) => line.trim() === '';

/** Last line index of the block that starts at `start`. */
function blockEnd(source, start) {
  const indent = indentOf(source[start]);
  let end = start;
  for (let i = start + 1; i < source.length; i++) {
    if (isBlank(source[i])) continue;
    if (indentOf(source[i]) > indent) {
      end = i;
      continue;
    }
    // A closing bracket at the opener's depth belongs to the block; anything else starts the next.
    return indentOf(source[i]) === indent && CLOSER.test(source[i]) ? i : end;
  }
  return end;
}

/** First line index of the function or block that encloses line index `at`. */
function blockStart(source, at) {
  let indent = isBlank(source[at]) ? Infinity : indentOf(source[at]);
  if (DEFINITION.test(source[at])) return at;
  let start = at;
  for (let i = at - 1; i >= 0 && indent > 0; i--) {
    if (isBlank(source[i]) || indentOf(source[i]) >= indent) continue;
    indent = indentOf(source[i]);
    start = i;
    if (DEFINITION.test(source[i])) break;
  }
  return start;
}

const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/** The enclosing block of line index `at`, or a window around it when the block is huge. */
function around(source, at) {
  const start = blockStart(source, at);
  const end = Math.max(blockEnd(source, start), at);
  if (end - start < MAX_BLOCK_LINES) return range(start, end);
  return range(Math.max(0, at - WINDOW), Math.min(source.length - 1, at + WINDOW));
}

const escape = (name) => name.replaceAll('$', '\\$');

/** Blocks that define a function the added lines call. */
function definitions(source, addedText) {
  const names = new Set(
    [...addedText.matchAll(/([A-Za-z_$][\w$]*)\s*\(/g)]
      .map((m) => m[1])
      .filter((name) => !NOT_CALLS.has(name)),
  );
  return [...names].flatMap((name) => {
    const defines = new RegExp(`\\b(function\\*?|const|let|def|func|fn)\\s+${escape(name)}\\b`);
    const at = source.findIndex((line) => defines.test(line));
    return at === -1 ? [] : range(at, blockEnd(source, at));
  });
}

/** Calls, elsewhere in the file, of a function whose definition line was added or changed. */
function callers(source, addedText) {
  const names = [...addedText.matchAll(/\b(?:function\*?|def|func|fn)\s+([A-Za-z_$][\w$]*)/g)];
  return names.flatMap(([, name]) => {
    const calls = new RegExp(`(^|[^\\w$])${escape(name)}\\s*\\(`);
    return source.flatMap((line, i) => (calls.test(line) ? range(i - 1, i + 1) : []));
  });
}

/**
 * Lines of the head file that are not in the diff but help review it: the blocks around each
 * change, the functions it calls, the callers of functions it changes, and the imports.
 * Added in that order until `maxChars` is spent.
 * @param {string} text the whole file at the PR's head commit
 * @param {{ lines: import('../github/patch.js').DiffLine[], addedLines: number[] }} fileDiff
 * @param {{ maxChars: number }} options
 * @returns {{ line: number, content: string }[]} sorted by line number
 */
export function buildContext(text, { lines, addedLines }, { maxChars }) {
  const source = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const inDiff = new Set(lines.map((l) => l.newLine).filter((n) => n !== null));
  const added = addedLines.filter((n) => n <= source.length);
  const addedText = lines
    .filter((l) => l.type === 'add')
    .map((l) => l.content)
    .join('\n');

  const wanted = [
    ...added.flatMap((n) => around(source, n - 1)),
    ...definitions(source, addedText),
    ...callers(source, addedText),
    ...source.flatMap((line, i) => (IMPORT.test(line) ? [i] : [])),
  ];

  const picked = new Set();
  let used = 0;
  for (const i of wanted) {
    if (i < 0 || i >= source.length || picked.has(i) || inDiff.has(i + 1)) continue;
    const cost = source[i].length + 8; // the line number and separators in the prompt
    if (used + cost > maxChars) continue;
    picked.add(i);
    used += cost;
  }
  return [...picked].sort((a, b) => a - b).map((i) => ({ line: i + 1, content: source[i] }));
}
