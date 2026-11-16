import nock from 'nock';
import { describe, expect, it } from 'vitest';
import { createReviewer } from '../../src/reviewer/reviewDiff.js';
import { createGeminiProvider } from '../../src/reviewer/providers/gemini.js';
import { createGroqProvider } from '../../src/reviewer/providers/groq.js';
import { ProviderError } from '../../src/reviewer/providers/errors.js';
import { FAST_QUEUE, SAMPLE_PATCH, answer, fileDiff } from '../helpers/reviewer.js';

const GROQ_HOST = 'https://api.groq.com';
const GROQ_PATH = '/openai/v1/chat/completions';
const GEMINI_HOST = 'https://generativelanguage.googleapis.com';
// The SDK picks the API version (currently v1); the tests should not depend on that choice.
const GEMINI_PATH = /^\/v1(beta)?\/models\/test-gemini-model:generateContent$/;

const groq = () =>
  createGroqProvider({
    apiKey: 'groq-key',
    baseURL: `${GROQ_HOST}/openai/v1`,
    model: 'test-groq-model',
    timeoutMs: 2000,
  });
const gemini = () =>
  createGeminiProvider({ apiKey: 'gemini-key', model: 'test-gemini-model', timeoutMs: 2000 });

const groqReply = (content) => ({
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
});
const geminiReply = (text) => ({
  candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }],
});
const messages = [
  { role: 'system', content: 'SYSTEM' },
  { role: 'user', content: 'USER' },
];

describe('groq provider', () => {
  it('sends model, schema-constrained output, reasoning settings and the API key', async () => {
    let body;
    const scope = nock(GROQ_HOST, { reqheaders: { authorization: 'Bearer groq-key' } })
      .post(GROQ_PATH, (b) => ((body = b), true))
      .reply(200, groqReply('{"comments":[]}'));

    expect(await groq().review(messages)).toBe('{"comments":[]}');

    expect(scope.isDone()).toBe(true);
    expect(body.model).toBe('test-groq-model');
    expect(body.messages).toEqual(messages);
    expect(body.response_format.type).toBe('json_schema');
    expect(body.response_format.json_schema).toMatchObject({ name: 'pr_review', strict: true });
    expect(body.response_format.json_schema.schema.required).toEqual(['comments']);
    expect(body.reasoning_effort).toBe('low');
    expect(body.max_completion_tokens).toBe(1500);
  });

  it('maps a 429 with retry-after (seconds) to a retryable ProviderError', async () => {
    nock(GROQ_HOST)
      .post(GROQ_PATH)
      .reply(429, { error: { message: 'Rate limit reached' } }, { 'retry-after': '7' });
    const err = await groq()
      .review(messages)
      .catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({
      provider: 'groq',
      status: 429,
      retryAfterMs: 7000,
      retryable: true,
    });
  });

  it('does not retry inside the SDK (the queue owns retries)', async () => {
    const scope = nock(GROQ_HOST)
      .post(GROQ_PATH)
      .once()
      .reply(500, { error: { message: 'boom' } });
    await expect(groq().review(messages)).rejects.toMatchObject({ status: 500 });
    expect(scope.isDone()).toBe(true); // a second SDK attempt would have failed with a nock "no match" error
  });

  it('treats a 401 as not retryable and never puts SDK text in the message', async () => {
    nock(GROQ_HOST)
      .post(GROQ_PATH)
      .reply(401, { error: { message: 'Invalid API key: groq-key-secret-part' } });
    const err = await groq()
      .review(messages)
      .catch((e) => e);
    expect(err.retryable).toBe(false);
    expect(err.message).toBe('groq request failed (HTTP 401)');
    expect(err.message).not.toMatch(/secret/);
  });

  it('maps a timeout to a retryable error without a status', async () => {
    // A server that accepts the request and never answers.
    nock(GROQ_HOST)
      .post(GROQ_PATH)
      .reply(() => new Promise(() => {}));
    const fast = createGroqProvider({
      apiKey: 'k',
      baseURL: `${GROQ_HOST}/openai/v1`,
      model: 'm',
      timeoutMs: 50,
    });
    const err = await fast.review(messages).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.status).toBeUndefined();
    expect(err.retryable).toBe(true);
  });

  it('returns an empty string when the model sends no content', async () => {
    nock(GROQ_HOST).post(GROQ_PATH).reply(200, groqReply(null));
    expect(await groq().review(messages)).toBe('');
  });
});

describe('gemini provider', () => {
  it('sends the system prompt separately, JSON mode, the schema and the API key', async () => {
    let body;
    const scope = nock(GEMINI_HOST, { reqheaders: { 'x-goog-api-key': 'gemini-key' } })
      .post(GEMINI_PATH, (b) => ((body = b), true))
      .reply(200, geminiReply('{"comments":[]}'));

    const repair = [
      ...messages,
      { role: 'assistant', content: 'BAD' },
      { role: 'user', content: 'FIX' },
    ];
    expect(await gemini().review(repair)).toBe('{"comments":[]}');

    expect(scope.isDone()).toBe(true);
    expect(body.systemInstruction.parts[0].text).toBe('SYSTEM');
    expect(body.contents.map((c) => [c.role, c.parts[0].text])).toEqual([
      ['user', 'USER'],
      ['model', 'BAD'],
      ['user', 'FIX'],
    ]);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseJsonSchema.required).toEqual(['comments']);
  });

  it('maps a 429 with a retryDelay in the body to a retryable ProviderError', async () => {
    nock(GEMINI_HOST)
      .post(GEMINI_PATH)
      .reply(429, {
        error: {
          code: 429,
          status: 'RESOURCE_EXHAUSTED',
          message: 'quota',
          details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '34s' }],
        },
      });
    const err = await gemini()
      .review(messages)
      .catch((e) => e);
    expect(err).toMatchObject({
      provider: 'gemini',
      status: 429,
      retryAfterMs: 34000,
      retryable: true,
    });
  });

  it('does not retry inside the SDK', async () => {
    const scope = nock(GEMINI_HOST)
      .post(GEMINI_PATH)
      .once()
      .reply(503, { error: { code: 503, message: 'overloaded' } });
    await expect(gemini().review(messages)).rejects.toMatchObject({ status: 503 });
    expect(scope.isDone()).toBe(true);
  });
});

describe('reviewDiff with the real providers (HTTP mocked)', () => {
  const reviewer = () =>
    createReviewer({
      providers: [groq(), gemini()],
      maxCommentsPerFile: 3,
      queueOptions: FAST_QUEUE,
    });
  const diff = fileDiff('src/users.js', SAMPLE_PATCH);

  it('falls back to Gemini when Groq is rate limited on every attempt', async () => {
    const groqScope = nock(GROQ_HOST)
      .post(GROQ_PATH)
      .times(3)
      .reply(429, { error: { message: 'tpm' } }, { 'retry-after': '0' });
    nock(GEMINI_HOST)
      .post(GEMINI_PATH)
      .reply(200, geminiReply(answer({ line: 3, message: 'via gemini' })));

    const result = await reviewer()(diff);

    expect(groqScope.isDone()).toBe(true);
    expect(result).toMatchObject({ provider: 'gemini', error: null });
    expect(result.comments[0]).toMatchObject({
      path: 'src/users.js',
      line: 3,
      message: 'via gemini',
    });
  });

  it('recovers from a single 429 by retrying Groq after the retry-after delay', async () => {
    nock(GROQ_HOST)
      .post(GROQ_PATH)
      .reply(429, { error: { message: 'tpm' } }, { 'retry-after': '0' });
    nock(GROQ_HOST)
      .post(GROQ_PATH)
      .reply(200, groqReply(answer({ line: 2 })));

    const result = await reviewer()(diff);
    expect(result.provider).toBe('groq');
    expect(result.comments).toHaveLength(1);
  });

  it('returns a graceful empty result when both providers are down', async () => {
    nock(GROQ_HOST)
      .post(GROQ_PATH)
      .times(3)
      .reply(503, { error: { message: 'down' } });
    nock(GEMINI_HOST)
      .post(GEMINI_PATH)
      .times(3)
      .reply(503, { error: { code: 503, message: 'down' } });

    const result = await reviewer()(diff);
    expect(result.comments).toEqual([]);
    expect(result.provider).toBeNull();
    expect(result.error).toMatch(
      /all_providers_failed: groq request failed \(HTTP 503\); gemini request failed \(HTTP 503\)/,
    );
  });

  it('repairs malformed Groq output with a second Groq request', async () => {
    let second;
    nock(GROQ_HOST).post(GROQ_PATH).reply(200, groqReply('{"comments": [{'));
    nock(GROQ_HOST)
      .post(GROQ_PATH, (b) => ((second = b), true))
      .reply(200, groqReply(answer({ line: 2 })));

    const result = await reviewer()(diff);
    expect(result.comments).toHaveLength(1);
    expect(second.messages.at(-1).content).toMatch(/rejected.*not valid JSON/s);
  });
});
