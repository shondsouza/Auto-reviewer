import { logger } from '../config/logger.js';
import {
  deleteReviewJobsByInstallation,
  deleteReviewJobsByRepoIds,
  deleteReviewsByInstallation,
  deleteReviewsByRepoIds,
  expireSessionAccess,
  recordInstallation,
  recordInstallationRemoved,
} from '../store/index.js';

/**
 * Remembers what was uninstalled so a review that was already queued does not recreate data
 * that was just deleted. Process-local: after a restart, pending jobs of removed repositories are
 * already gone from the stored queue (deleted below), so nothing needs remembering. Entries are small numbers; they are cleared when access is granted again.
 */
const removedInstallations = new Set();
// Keyed by installation and repository: a repo removed from one installation may be installed
// again under a new installation (uninstall + reinstall arrives as `installation.created`, which
// lists no repos), and that installation must not inherit the old block.
const removedRepos = new Set();
const repoKey = (installationId, repoId) => `${installationId}:${repoId}`;

/** True when this installation, or this repository in it, was uninstalled since the process started. */
export function isAccessRemoved({ installationId, repoId }) {
  return (
    removedInstallations.has(installationId) || removedRepos.has(repoKey(installationId, repoId))
  );
}

/** Test helper: forget everything. */
export function resetAccessChanges() {
  removedInstallations.clear();
  removedRepos.clear();
}

/**
 * @typedef {{ type: 'installation_deleted', installationId: number }
 *   | { type: 'repos_removed', installationId: number, repoIds: number[] }
 *   | { type: 'installation_created', installationId: number, account?: { login: string, type?: string } }
 *   | { type: 'repos_added', installationId: number, repoIds: number[] }} AccessChange
 */

/**
 * Apply an install / uninstall event. Uninstalling deletes the stored reviews; installing
 * again clears the "removed" memory so new reviews are accepted. Throws if the database fails,
 * so the webhook answers 500 and GitHub's delivery is marked failed (and redelivered at start-up).
 * @param {AccessChange} change
 * @returns {Promise<void>}
 */
export async function applyAccessChange(change) {
  switch (change.type) {
    case 'installation_deleted': {
      removedInstallations.add(change.installationId);
      // Pending jobs first: one re-queued after a restart would otherwise recreate the data,
      // because the in-memory "removed" sets above do not survive the restart.
      await deleteReviewJobsByInstallation(change.installationId);
      const deleted = await deleteReviewsByInstallation(change.installationId);
      await recordInstallationRemoved(change.installationId);
      logger.info({ installationId: change.installationId, deleted }, 'installation removed');
      break;
    }
    case 'repos_removed': {
      for (const id of change.repoIds) removedRepos.add(repoKey(change.installationId, id));
      await deleteReviewJobsByRepoIds(change.installationId, change.repoIds);
      const deleted = await deleteReviewsByRepoIds(change.installationId, change.repoIds);
      logger.info(
        { installationId: change.installationId, repos: change.repoIds.length, deleted },
        'repositories removed from installation',
      );
      break;
    }
    case 'installation_created':
      // Not cleared from removedInstallations: a reinstall has a new id, so a `created` for an id
      // we saw deleted is a replayed delivery.
      await recordInstallation({
        installationId: change.installationId,
        accountLogin: change.account?.login,
        accountType: change.account?.type,
      });
      break;
    case 'repos_added':
      for (const id of change.repoIds) removedRepos.delete(repoKey(change.installationId, id));
      break;
  }
  // Whoever is signed in sees the change on their next page load, not up to 5 minutes later.
  await expireSessionAccess();
}
