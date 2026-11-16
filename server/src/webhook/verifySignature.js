import { Webhooks } from '@octokit/webhooks';
import { env } from '../config/env.js';

// @octokit/webhooks computes HMAC-SHA256 over the payload and compares it with
// crypto.timingSafeEqual, so the check does not leak how many characters matched.
const webhooks = new Webhooks({ secret: env.GITHUB_WEBHOOK_SECRET });

/**
 * Check the X-Hub-Signature-256 header against the raw request body.
 * @param {Buffer} rawBody exact bytes GitHub sent (re-serialised JSON would not match)
 * @param {string|undefined} signatureHeader e.g. "sha256=ab12..."
 * @returns {Promise<boolean>} false for a missing, malformed or wrong signature; never throws
 */
export async function verifySignature(rawBody, signatureHeader) {
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0 || !signatureHeader) return false;
  try {
    return await webhooks.verify(rawBody.toString('utf8'), signatureHeader);
  } catch {
    return false;
  }
}
