import { App } from '@octokit/app';
import { Octokit } from '@octokit/core';
import { env } from '../config/env.js';

let app;

/**
 * Authenticate as the GitHub App installation that sent the webhook. @octokit/app signs a
 * short-lived JWT with the private key, exchanges it for an installation token, and caches
 * that token until it expires. This is the only place credentials are handled.
 * @param {number} installationId from the webhook payload
 * @returns {Promise<import('@octokit/core').Octokit>}
 */
export function getInstallationOctokit(installationId) {
  // Created lazily so importing this module has no side effects.
  app ??= new App({
    appId: env.GITHUB_APP_ID,
    privateKey: env.GITHUB_PRIVATE_KEY,
    // Every GitHub call (including the token exchange) gets a timeout, so a hung connection cannot
    // block the review queue forever. Octokit has no timeout option of its own: it only passes
    // an AbortSignal through to fetch, so we wrap fetch.
    Octokit: Octokit.defaults({
      userAgent: 'pr-sentinel',
      request: {
        fetch: (url, options) =>
          fetch(url, {
            ...options,
            signal: options.signal ?? AbortSignal.timeout(env.GITHUB_TIMEOUT_MS),
          }),
      },
    }),
  });
  return app.getInstallationOctokit(installationId);
}
