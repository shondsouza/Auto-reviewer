// Pure scoring for the evaluation harness: no network, no files.

// A finding this many lines from the labelled one still counts: models often point at the line
// that uses the bad value instead of the one that creates it.
const LINE_TOLERANCE = 1;

/**
 * Match one case's findings to its expected bugs, each used at most once. A finding with the
 * right category is matched first, so another remark on a nearby line cannot take its place;
 * within that, closest line first.
 * @returns {{ finding: object, expected: object|null }[]} one entry per finding
 */
export function matchFindings(findings, expected, tolerance = LINE_TOLERANCE) {
  const free = new Set(expected);
  const matched = new Map();
  for (const sameCategory of [true, false]) {
    for (let distance = 0; distance <= tolerance; distance++) {
      for (const finding of findings) {
        if (matched.has(finding)) continue;
        const hit = [...free].find(
          (e) =>
            Math.abs(e.line - finding.line) === distance &&
            (!sameCategory || e.categories.includes(finding.category)),
        );
        if (!hit) continue;
        free.delete(hit);
        matched.set(finding, hit);
      }
    }
  }
  return findings.map((finding) => ({ finding, expected: matched.get(finding) ?? null }));
}

const ratio = (part, whole) => (whole === 0 ? null : part / whole);

/**
 * Discarded findings that pointed at a labelled bug no kept finding covered: what the filters
 * cost in recall.
 * @param {{ id: string, expected: object[], findings: object[], rejected?: object[] }[]} results
 */
export function lostBugs(results) {
  return results.flatMap((r) => {
    const found = new Set(matchFindings(r.findings, r.expected).map((m) => m.expected));
    const open = r.expected.filter((e) => !found.has(e));
    return matchFindings(r.rejected ?? [], open)
      .filter((m) => m.expected)
      .map(({ finding }) => ({ id: r.id, ...finding }));
  });
}

const HEADLINE = [
  'precision',
  'recall',
  'cleanFalsePositiveRate',
  'categoryAccuracy',
  'findingsPerCase',
];

/**
 * Mean, lowest and highest of each headline number over several runs. Model output varies
 * between runs, so one run alone can mislead.
 * @param {object[]} scores results of scoreResults, one per run
 */
export function summariseRuns(scores) {
  return Object.fromEntries(
    HEADLINE.map((key) => {
      const values = scores.map((s) => s[key]).filter((v) => v !== null);
      if (values.length === 0) return [key, null];
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      return [key, { mean, min: Math.min(...values), max: Math.max(...values) }];
    }),
  );
}

/**
 * @param {{ id: string, expected: object[], findings: object[], error?: string|null }[]} results
 *   Cases with an `error` were never reviewed: they are listed, not scored.
 */
export function scoreResults(results) {
  const scored = results.filter((r) => !r.error);
  let findings = 0;
  let hits = 0;
  let expected = 0;
  let categoryRight = 0;
  const byConfidence = {};
  const byCategory = {};
  const missed = [];
  const falsePositives = [];

  for (const r of scored) {
    const matches = matchFindings(r.findings, r.expected);
    const found = new Set(matches.map((m) => m.expected).filter(Boolean));
    expected += r.expected.length;
    for (const e of r.expected) {
      // Recall is grouped by the bug's first (main) category.
      const row = (byCategory[e.categories[0]] ??= { expected: 0, found: 0 });
      row.expected += 1;
      if (found.has(e)) row.found += 1;
      else missed.push({ id: r.id, line: e.line, category: e.categories[0] });
    }
    for (const { finding, expected: hit } of matches) {
      findings += 1;
      const row = (byConfidence[finding.confidence ?? 'unknown'] ??= { findings: 0, correct: 0 });
      row.findings += 1;
      if (!hit) {
        falsePositives.push({ id: r.id, line: finding.line, message: finding.message });
        continue;
      }
      hits += 1;
      row.correct += 1;
      if (hit.categories.includes(finding.category)) categoryRight += 1;
    }
  }

  const clean = scored.filter((r) => r.expected.length === 0);
  return {
    cases: scored.length,
    errored: results.filter((r) => r.error).map((r) => ({ id: r.id, error: r.error })),
    findings,
    precision: ratio(hits, findings),
    recall: ratio(hits, expected),
    categoryAccuracy: ratio(categoryRight, hits),
    cleanCases: clean.length,
    cleanFalsePositiveRate: ratio(clean.filter((r) => r.findings.length > 0).length, clean.length),
    findingsPerCase: ratio(findings, scored.length),
    byConfidence,
    byCategory,
    missed,
    falsePositives,
  };
}
