import { Session } from './sessionModel.js';

/** @param {object} doc fields of sessionModel (with `_id` = hashed session id) */
export async function createSession(doc) {
  await Session.create(doc);
}

/**
 * @param {string} id hashed session id
 * @returns {Promise<object|null>} the session, or null if unknown or expired
 */
export async function findSession(id) {
  const doc = await Session.findOne({ _id: id, expiresAt: { $gt: new Date() } }).lean();
  return doc ? { ...doc, id: doc._id } : null;
}

export async function deleteSession(id) {
  await Session.deleteOne({ _id: id });
}

/** Sign a user out everywhere (used when they revoke the App on GitHub). */
export async function deleteSessionsForUser(userId) {
  const { deletedCount } = await Session.deleteMany({ userId });
  return deletedCount;
}

export async function saveSessionAccess(id, { repoIds, truncated }) {
  await Session.updateOne(
    { _id: id },
    { $set: { repoIds, accessTruncated: truncated, accessFetchedAt: new Date() } },
  );
}

/**
 * Make every session re-check its repositories with GitHub on its next request. Called when
 * the App is installed, uninstalled or its repository list changes, so a new install shows up
 * at once and a removed one disappears at once, instead of after the cache window.
 * @returns {Promise<number>} sessions marked stale
 */
export async function expireSessionAccess() {
  const { modifiedCount } = await Session.updateMany(
    { accessFetchedAt: { $exists: true } },
    { $unset: { accessFetchedAt: 1 } },
  );
  return modifiedCount;
}
