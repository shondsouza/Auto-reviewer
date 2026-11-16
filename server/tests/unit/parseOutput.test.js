import { describe, expect, it } from 'vitest';
import { parseLlmOutput } from '../../src/reviewer/parseOutput.js';
import { answer } from '../helpers/reviewer.js';

describe('parseLlmOutput', () => {
  it('parses valid output', () => {
    const result = parseLlmOutput(answer({ line: 5, message: 'x' }));
    expect(result.ok).toBe(true);
    expect(result.comments).toHaveLength(1);
    expect(result.comments[0].line).toBe(5);
  });

  it('accepts output wrapped in a markdown code fence', () => {
    expect(parseLlmOutput('```json\n' + answer({}) + '\n```').ok).toBe(true);
    expect(parseLlmOutput('```\n{"comments":[]}\n```').ok).toBe(true);
  });

  it('reports invalid JSON', () => {
    const result = parseLlmOutput('{"comments": [');
    expect(result).toMatchObject({ ok: false });
    expect(result.problem).toMatch(/not valid JSON/);
  });

  it('reports schema violations with the offending path', () => {
    const result = parseLlmOutput(
      JSON.stringify({ comments: [{ line: 'two', severity: 'warning' }] }),
    );
    expect(result.ok).toBe(false);
    expect(result.problem).toMatch(/does not match the schema/);
    expect(result.problem).toContain('comments.0.line');
  });

  it('rejects the wrong top-level shape and empty text', () => {
    expect(parseLlmOutput('[]').ok).toBe(false);
    expect(parseLlmOutput('').ok).toBe(false);
    expect(parseLlmOutput('Sure! Here are my comments:').ok).toBe(false);
  });
});
