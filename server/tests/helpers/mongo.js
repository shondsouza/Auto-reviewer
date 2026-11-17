import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../../src/store/index.js';
import { Review } from '../../src/store/reviewModel.js';
import { Usage } from '../../src/store/usageModel.js';
import { Session } from '../../src/store/sessionModel.js';

/**
 * Start an in-memory MongoDB and connect the store to it. A real server means real index
 * behaviour, which the idempotency tests depend on.
 * @returns {Promise<{ uri: string, clear: () => Promise<void>, stop: () => Promise<void> }>}
 */
export async function startTestDb() {
  const server = await MongoMemoryServer.create();
  const uri = server.getUri();
  await connectDb(uri);
  return {
    uri,
    clear: () =>
      Promise.all([Review.deleteMany({}), Session.deleteMany({}), Usage.deleteMany({})]).then(
        () => undefined,
      ),
    async stop() {
      await disconnectDb();
      await server.stop();
    },
  };
}
