import { z } from 'zod';

// Only the fields we use: GitHub sends hundreds more and we should not depend on them.
const pullRequestPayload = z.object({
  action: z.string(),
  number: z.number().int().positive(),
  installation: z.object({ id: z.number().int().positive() }),
  repository: z.object({
    id: z.number().int().positive(),
    name: z.string().min(1),
    private: z.boolean().optional(),
    owner: z.object({ login: z.string().min(1) }),
  }),
  pull_request: z.object({
    title: z.string(),
    html_url: z.url(),
    draft: z.boolean().optional(),
    labels: z.array(z.object({ name: z.string() })).default([]),
    user: z.object({ login: z.string(), type: z.string().optional() }),
    head: z.object({ sha: z.string().regex(/^[0-9a-f]{40}$/i) }),
  }),
});

const installationPayload = z.object({
  action: z.string(),
  installation: z.object({
    id: z.number().int().positive(),
    account: z.object({ login: z.string(), type: z.string().optional() }).optional(),
  }),
});
const closedPayload = z.object({
  number: z.number().int().positive(),
  installation: z.object({ id: z.number().int().positive() }),
  repository: z.object({
    id: z.number().int().positive(),
    name: z.string().min(1),
    owner: z.object({ login: z.string().min(1) }),
  }),
});
const repoRef = z.object({ id: z.number().int().positive() });
const installationReposPayload = installationPayload.extend({
  repositories_added: z.array(repoRef).default([]),
  repositories_removed: z.array(repoRef).default([]),
});

/** PR actions that mean "new code to review". Everything else is ignored. */
const REVIEWABLE_ACTIONS = new Set(['opened', 'synchronize', 'reopened', 'ready_for_review']);

/**
 * Decide what to do with a verified webhook event.
 * @param {string|undefined} eventName value of X-GitHub-Event
 * @param {string} deliveryId value of X-GitHub-Delivery
 * @param {unknown} payload parsed JSON body
 * @returns {{ job: import('../services/enqueueReview.js').ReviewJob }
 *   | { feedback: { installationId: number, repoId: number, owner: string, repo: string, prNumber: number } }
 *   | { access: import('../services/accessChanges.js').AccessChange }
 *   | { ignored: string }}
 * @throws {z.ZodError} if a reviewable pull_request payload is missing fields we need
 */
export function parseEvent(eventName, deliveryId, payload) {
  if (eventName === 'installation') return parseInstallation(payload);
  if (eventName === 'installation_repositories') return parseInstallationRepos(payload);
  if (eventName !== 'pull_request') return { ignored: 'unsupported_event' };
  // Read the action before full validation so unrelated actions (labeled, closed, ...)
  // are ignored even if their payload shape differs.
  const action =
    payload && typeof payload === 'object' ? /** @type {any} */ (payload).action : undefined;
  if (action === 'closed') {
    const p = closedPayload.parse(payload);
    return {
      feedback: {
        installationId: p.installation.id,
        repoId: p.repository.id,
        owner: p.repository.owner.login,
        repo: p.repository.name,
        prNumber: p.number,
      },
    };
  }
  if (!REVIEWABLE_ACTIONS.has(action)) return { ignored: 'unsupported_action' };

  const p = pullRequestPayload.parse(payload);
  const optOut = optOutReason(p.pull_request);
  if (optOut) return { ignored: optOut };
  return {
    job: {
      deliveryId,
      installationId: p.installation.id,
      repoId: p.repository.id,
      // Fail closed: a payload without the flag is treated as private, so its code only goes to
      // providers approved for private repositories.
      repoPrivate: p.repository.private ?? true,
      owner: p.repository.owner.login,
      repo: p.repository.name,
      prNumber: p.number,
      prTitle: p.pull_request.title,
      prUrl: p.pull_request.html_url,
      author: p.pull_request.user.login,
      headSha: p.pull_request.head.sha,
    },
  };
}

/** @type {(payload: unknown) => any} */
function parseInstallation(payload) {
  const p = installationPayload.parse(payload);
  const installationId = p.installation.id;
  if (p.action === 'deleted') return { access: { type: 'installation_deleted', installationId } };
  if (p.action === 'created')
    return {
      access: { type: 'installation_created', installationId, account: p.installation.account },
    };
  return { ignored: 'unsupported_action' };
}

/** @type {(payload: unknown) => any} */
function parseInstallationRepos(payload) {
  const p = installationReposPayload.parse(payload);
  const installationId = p.installation.id;
  if (p.action === 'removed') {
    const repoIds = p.repositories_removed.map((r) => r.id);
    return { access: { type: 'repos_removed', installationId, repoIds } };
  }
  if (p.action === 'added') {
    const repoIds = p.repositories_added.map((r) => r.id);
    return { access: { type: 'repos_added', installationId, repoIds } };
  }
  return { ignored: 'unsupported_action' };
}

// The first of each is the documented one; the old project name still works.
export const SKIP_LABELS = ['skip-autoreviewer', 'skip-sentinel'];
export const SKIP_TITLE_TAGS = ['[skip autoreviewer]', '[skip sentinel]'];

/** Why this PR should not be reviewed, decided from the webhook payload alone (no API call). */
function optOutReason(pr) {
  if (pr.draft) return 'draft';
  if (pr.user.type === 'Bot' || pr.user.login.endsWith('[bot]')) return 'bot_author';
  if (pr.labels.some((l) => SKIP_LABELS.includes(l.name.toLowerCase()))) return 'skip_label';
  const title = pr.title.toLowerCase();
  if (SKIP_TITLE_TAGS.some((tag) => title.includes(tag))) return 'skip_title';
  return null;
}
