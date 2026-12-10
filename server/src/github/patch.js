/**
 * @typedef {Object} DiffLine
 * @property {'add'|'del'|'context'} type
 * @property {number|null} oldLine line number in the old file (null for added lines)
 * @property {number|null} newLine line number in the new file (null for deleted lines)
 * @property {string} content the line without its leading +/-/space
 */

const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/**
 * Parse a unified diff patch (as returned by the GitHub files API) into numbered lines.
 * Pure function. `addedLines` is what the reviewer validates LLM comments against:
 * GitHub only accepts inline comments on lines that exist in the diff.
 * @param {string|null|undefined} patch hunks only, no ---/+++ file headers
 * @returns {{ lines: DiffLine[], addedLines: number[] }}
 */
export function parsePatch(patch) {
  /** @type {DiffLine[]} */
  const lines = [];
  if (!patch) return { lines, addedLines: [] };

  const rows = patch.split('\n');
  if (rows.at(-1) === '') rows.pop(); // trailing newline, not a real context line

  let oldLine = 0;
  let newLine = 0;
  for (const row of rows) {
    const hunk = HUNK_HEADER.exec(row);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
    } else if (row.startsWith('\\')) {
      continue; // "\ No newline at end of file": metadata about the previous line
    } else if (row.startsWith('+')) {
      lines.push({ type: 'add', oldLine: null, newLine: newLine++, content: row.slice(1) });
    } else if (row.startsWith('-')) {
      lines.push({ type: 'del', oldLine: oldLine++, newLine: null, content: row.slice(1) });
    } else {
      // Context line. An empty row is a blank context line whose leading space was stripped.
      lines.push({
        type: 'context',
        oldLine: oldLine++,
        newLine: newLine++,
        content: row.slice(1),
      });
    }
  }

  const addedLines = lines.filter((l) => l.type === 'add').map((l) => l.newLine);
  return { lines, addedLines };
}
