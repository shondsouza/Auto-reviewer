import { Admin } from './adminModel.js';

const norm = (email) => String(email).trim().toLowerCase();

/**
 * @param {string[]} emails verified emails of the user signing in
 * @returns {Promise<string|null>} the first one on the admin list, or null
 */
export async function findAdminEmail(emails) {
  if (!emails?.length) return null;
  const doc = await Admin.findOne({ _id: { $in: emails.map(norm) } }).lean();
  return doc?._id ?? null;
}

/** True while this email is still on the admin list (checked on every request). */
export async function isAdminEmail(email) {
  if (!email) return false;
  return Boolean(await Admin.exists({ _id: norm(email) }));
}

export async function addAdmin(email) {
  await Admin.updateOne(
    { _id: norm(email) },
    { $setOnInsert: { _id: norm(email) } },
    { upsert: true },
  );
}

/** @returns {Promise<boolean>} whether an entry was removed */
export async function removeAdmin(email) {
  const { deletedCount } = await Admin.deleteOne({ _id: norm(email) });
  return deletedCount > 0;
}

/** @returns {Promise<string[]>} */
export async function listAdmins() {
  return (await Admin.find().sort({ _id: 1 }).lean()).map((d) => d._id);
}
