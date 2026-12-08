import { describe, expect, it } from 'vitest';
import { verifySignature } from '../../src/webhook/verifySignature.js';
import { sign } from '../helpers/webhook.js';

const body = Buffer.from(JSON.stringify({ action: 'opened', number: 1 }));

describe('verifySignature', () => {
  it('accepts the signature GitHub would send for these exact bytes', async () => {
    expect(await verifySignature(body, sign(body))).toBe(true);
  });

  it('rejects a signature made with another secret', async () => {
    expect(await verifySignature(body, sign(body, 'not-the-secret'))).toBe(false);
  });

  it('rejects a signature for different bytes', async () => {
    const tampered = Buffer.from(body.toString().replace('opened', 'closed'));
    expect(await verifySignature(tampered, sign(body))).toBe(false);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['without the sha256= prefix', 'deadbeef'],
    ['with the wrong algorithm', 'sha1=0123456789abcdef0123456789abcdef01234567'],
    ['with a short digest', 'sha256=abc'],
    ['with non-hex characters', `sha256=${'z'.repeat(64)}`],
  ])('rejects a header that is %s, without throwing', async (_label, header) => {
    expect(await verifySignature(body, header)).toBe(false);
  });

  it('rejects an empty or non-Buffer body', async () => {
    expect(await verifySignature(Buffer.alloc(0), sign(Buffer.alloc(0)))).toBe(false);
    expect(await verifySignature(body.toString(), sign(body))).toBe(false);
    expect(await verifySignature(undefined, sign(body))).toBe(false);
  });
});
