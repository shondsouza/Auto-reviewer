import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

/**
 * Start an in-memory MongoDB and connect Mongoose to it.
 * Used by store tests from Phase 6 onward; a real server means real index behaviour.
 * @returns {Promise<{ uri: string, stop: () => Promise<void> }>}
 */
export async function startTestDb() {
  const server = await MongoMemoryServer.create();
  const uri = server.getUri();
  await mongoose.connect(uri);
  return {
    uri,
    async stop() {
      await mongoose.disconnect();
      await server.stop();
    },
  };
}
