import { before, after, beforeEach } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../../src/lib/db.js';

// Call once at the top level of a test file. `node --test` runs each file in its
// own process, so every file gets an isolated in-memory MongoDB.
export function setupTestDB() {
  let mongod;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDB(mongod.getUri());
    // Build unique/TTL indexes up front so duplicate-key tests are deterministic.
    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
  });

  beforeEach(async () => {
    const collections = Object.values(mongoose.connection.collections);
    await Promise.all(collections.map((c) => c.deleteMany({})));
  });

  after(async () => {
    await disconnectDB();
    await mongod?.stop();
  });
}
