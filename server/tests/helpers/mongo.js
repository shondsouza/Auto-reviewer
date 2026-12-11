import { MongoMemoryServer } from 'mongodb-memory-server';
import { Admin } from '../../src/store/adminModel.js';
import { connectDb, disconnectDb } from '../../src/store/index.js';
import { Review } from '../../src/store/reviewModel.js';
import { ReviewJob } from '../../src/store/reviewJobModel.js';
import { Usage } from '../../src/store/usageModel.js';
import { Session } from '../../src/store/sessionModel.js';
import { VisitLog } from '../../src/store/visitLogModel.js';
import { VisitSession } from '../../src/store/visitSessionModel.js';
import { Visit } from '../../src/store/visitModel.js';
import { forgetVisitSalt } from '../../src/store/index.js';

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
      Promise.all([
        Review.deleteMany({}),
        ReviewJob.deleteMany({}),
        Session.deleteMany({}),
        Usage.deleteMany({}),
        Visit.deleteMany({}),
        VisitLog.deleteMany({}),
        VisitSession.deleteMany({}),
        Admin.deleteMany({}),
      ]).then(() => forgetVisitSalt()),
    async stop() {
      await disconnectDb();
      await server.stop();
    },
  };
}
