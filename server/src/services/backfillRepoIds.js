import { getRepository } from '../github/index.js';
import { logger } from '../config/logger.js';
import { listReposMissingRepoId, setRepoIdForRepo } from '../store/index.js';

/**
 * Give reviews that were saved before login existed a repository id, so access control can
 * apply to them. Until a review has one it is visible to nobody (it fails closed). A repository
 * that no longer exists or is no longer installed simply stays hidden. Never throws.
 * @returns {Promise<number>} how many reviews were updated
 */
export async function backfillRepoIds() {
  let updated = 0;
  try {
    for (const { installationId, owner, repo } of await listReposMissingRepoId()) {
      try {
        const found = await getRepository({ installationId, owner, repo });
        updated += await setRepoIdForRepo(
          { installationId, owner, repo },
          { repoId: found.id, repoPrivate: found.private },
        );
      } catch (err) {
        logger.warn(
          { installationId, repo: `${owner}/${repo}`, status: err.status },
          'could not backfill repository id',
        );
      }
    }
    if (updated > 0) logger.info({ updated }, 'backfilled repository ids');
  } catch (err) {
    logger.warn({ err }, 'repository id backfill failed');
  }
  return updated;
}
