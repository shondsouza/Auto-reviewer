import { Installation } from './installationModel.js';

/**
 * Record a new installation. GitHub gives a reinstall a new installation id, so a `created` event
 * for an id already marked removed is a late or replayed delivery: it must not bring the account
 * name back or make the installation look active again.
 */
export async function recordInstallation({ installationId, accountLogin, accountType }) {
  try {
    await Installation.updateOne(
      { _id: installationId, removedAt: { $exists: false } },
      { $set: { accountLogin, accountType, installedAt: new Date() } },
      { upsert: true },
    );
  } catch (err) {
    if (err.code !== 11000) throw err; // the removed record already exists: leave it alone
  }
}

/** Mark an installation removed and forget who it belonged to. */
export async function recordInstallationRemoved(installationId) {
  await Installation.updateOne(
    { _id: installationId },
    { $set: { removedAt: new Date() }, $unset: { accountLogin: '', accountType: '' } },
    { upsert: true },
  );
}

/** @returns {Promise<{ total: number, active: number }>} installs ever recorded, and still installed */
export async function countInstallations() {
  const [total, active] = await Promise.all([
    Installation.countDocuments(),
    Installation.countDocuments({ removedAt: { $exists: false } }),
  ]);
  return { total, active };
}
