import mongoose from 'mongoose';
import { Review } from './reviewModel.js';
import { Session } from './sessionModel.js';

/**
 * Connect to MongoDB and make sure the indexes exist before returning, because the
 * idempotency guarantee depends on the unique index.
 * @param {string} uri
 * @returns {Promise<void>}
 */
export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000, socketTimeoutMS: 30_000 });
  await Review.init();
  await Session.init();
}

/** @returns {Promise<void>} */
export async function disconnectDb() {
  await mongoose.disconnect();
}

/** @returns {boolean} true when the driver has an open connection (used by GET /health) */
export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}
