import { createHmac } from 'node:crypto';
import request from 'supertest';
import { readFileSync } from 'node:fs';

/** Load a webhook fixture as an object. */
export function loadFixture(name) {
  return JSON.parse(
    readFileSync(new URL(`../fixtures/webhooks/${name}.json`, import.meta.url), 'utf8'),
  );
}

/** Sign a body the way GitHub does, using the secret from tests/helpers/setup.js. */
export function sign(body, secret = process.env.GITHUB_WEBHOOK_SECRET) {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

/**
 * POST a payload to the webhook route with a valid signature (override via options).
 * @param {import('express').Express} app
 * @param {object|string} payload
 * @param {{ event?: string, delivery?: string, signature?: string|null }} [options]
 */
export function postWebhook(
  app,
  payload,
  { event = 'pull_request', delivery = 'd-1', signature } = {},
) {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const req = request(app)
    .post('/webhooks/github')
    .set('content-type', 'application/json')
    .set('x-github-event', event);
  if (delivery !== null) req.set('x-github-delivery', delivery);
  const sig = signature === undefined ? sign(body) : signature;
  if (sig !== null) req.set('x-hub-signature-256', sig);
  return req.send(body);
}
