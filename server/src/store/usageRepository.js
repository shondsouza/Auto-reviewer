import { Usage } from './usageModel.js';

const DUPLICATE_KEY = 11000;
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/** UTC calendar day, "YYYY-MM-DD". */
export const utcDay = (now = new Date()) => now.toISOString().slice(0, 10);

/**
 * Add to a counter only while it is under its limit. The filter and the increment are one
 * atomic operation. When the filter fails on an existing document the upsert collides on _id,
 * which is how "over the limit" shows up.
 * @returns {Promise<boolean>} true when the increment was applied
 */
async function incrementWithin(id, field, amount, max, now) {
  // The filter only guards an existing counter: on the first use of the day there is no
  // document yet, so the upsert would insert one already over the limit. An amount that can
  // never fit is refused up front instead.
  if (amount > max) return false;
  try {
    await Usage.updateOne(
      { _id: id, [field]: { $lte: max - amount } },
      { $inc: { [field]: amount }, $setOnInsert: { expiresAt: new Date(now.getTime() + KEEP_MS) } },
      { upsert: true },
    );
    return true;
  } catch (err) {
    if (err.code === DUPLICATE_KEY) return false;
    throw err;
  }
}

/**
 * Reserve one file's worth of quota before it is sent to an LLM.
 * @param {{ installationId: number, estTokens: number,
 *   caps: { installationFiles: number, globalTokens: number }, now?: Date }} params
 * @returns {Promise<{ ok: true } | { ok: false, reason: 'installation' | 'global' }>}
 */
export async function reserveUsage({ installationId, estTokens, caps, now = new Date() }) {
  const day = utcDay(now);
  const installationKey = `${day}:${installationId}`;
  if (!(await incrementWithin(installationKey, 'files', 1, caps.installationFiles, now))) {
    return { ok: false, reason: 'installation' };
  }
  const giveFileBack = () => Usage.updateOne({ _id: installationKey }, { $inc: { files: -1 } });
  let globalOk;
  try {
    globalOk = await incrementWithin(`${day}:global`, 'tokens', estTokens, caps.globalTokens, now);
  } catch (err) {
    // The file will not be reviewed (the caller treats a throw as "no quota"), so it must not
    // use up one of the installation's daily files. Best effort: the database just failed, so
    // the give-back may fail too, and the original error is the one worth reporting.
    await giveFileBack().catch(() => {});
    throw err;
  }
  if (!globalOk) {
    await giveFileBack();
    return { ok: false, reason: 'global' };
  }
  return { ok: true };
}

/**
 * Record that a "daily limit reached" notice was posted on a PR today.
 * @returns {Promise<boolean>} true the first time per PR per day, false afterwards
 */
export async function claimLimitNotice({ repoId, prNumber, now = new Date() }) {
  try {
    await Usage.create({
      _id: `${utcDay(now)}:notice:${repoId}:${prNumber}`,
      expiresAt: new Date(now.getTime() + KEEP_MS),
    });
    return true;
  } catch (err) {
    if (err.code === DUPLICATE_KEY) return false;
    throw err;
  }
}

/**
 * Quota used on one UTC day: the global token estimate and files per installation (no names,
 * just counts).
 * @returns {Promise<{ tokens: number, installations: number, files: number }>}
 */
export async function getDayUsage(now = new Date()) {
  const day = utcDay(now);
  const docs = await Usage.find({ _id: { $regex: `^${day}:(global|\\d+)$` } }).lean();
  let tokens = 0;
  let installations = 0;
  let files = 0;
  for (const d of docs) {
    if (d._id.endsWith(':global')) tokens = d.tokens;
    else {
      installations += 1;
      files += d.files;
    }
  }
  return { tokens, installations, files };
}
