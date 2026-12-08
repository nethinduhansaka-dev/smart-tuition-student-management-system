import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { MongoMemoryReplSet, MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  connectDatabase,
  databaseReady,
  readDatabaseConfig,
} from "../src/config/database.js";

const local = "mongodb://127.0.0.1:27017/stsms?replicaSet=stsms-dev";
const atlas =
  "mongodb+srv://example-user:example-password@example.mongodb.net/stsms?retryWrites=true";
const binary = {
  downloadDir: fileURLToPath(
    new URL("../.local-data/mongodb-binaries/", import.meta.url),
  ),
};
const waitFor = async (predicate) => {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await delay(100);
  }
  assert.fail("MongoDB did not reach the expected connection state.");
};

test("database selector isolates the two targets and retains explicit legacy configuration", () => {
  const base = { MONGODB_LOCAL_URI: local, MONGODB_ATLAS_URI: atlas };
  const development = readDatabaseConfig({ ...base, MONGODB_TARGET: "local" });
  const hosted = readDatabaseConfig({ ...base, MONGODB_TARGET: "atlas" });
  assert.equal(development.uri, local);
  assert.equal(hosted.uri, atlas);
  assert.equal(hosted.target, "atlas");
  assert.equal(readDatabaseConfig({ MONGODB_URI: local }).target, "local");
  assert.throws(() => readDatabaseConfig(base), /Set MONGODB_TARGET/);
  assert.throws(
    () => readDatabaseConfig({ MONGODB_URI: local, MONGODB_TARGET: "atlas" }),
    /MONGODB_ATLAS_URI/,
  );
  assert.throws(
    () =>
      readDatabaseConfig({ MONGODB_TARGET: "atlas", MONGODB_ATLAS_URI: local }),
    /Atlas cluster/,
  );
  assert.throws(
    () =>
      readDatabaseConfig({
        MONGODB_TARGET: "local",
        MONGODB_LOCAL_URI: "mongodb://localhost,example.net/stsms",
      }),
    /loopback/,
  );
  assert.throws(
    () => readDatabaseConfig({ MONGODB_URI: "mongodb://localhost/" }),
    /explicit application database/,
  );
  assert.throws(
    () => readDatabaseConfig({ MONGODB_URI: "mongodb://localhost/admin" }),
    /application database/,
  );
  assert.throws(
    () =>
      readDatabaseConfig({
        MONGODB_URI: "mongodb://localhost/stsms?dbName=wrong",
      }),
    /application database/,
  );
  assert.throws(
    () =>
      readDatabaseConfig({
        MONGODB_TARGET: "atlas",
        MONGODB_ATLAS_URI: atlas + "&tlsAllowInvalidCertificates=true",
      }),
    /TLS/,
  );
  assert.throws(
    () =>
      readDatabaseConfig({
        MONGODB_URI: local,
        MONGODB_MIN_POOL_SIZE: "3",
        MONGODB_MAX_POOL_SIZE: "2",
      }),
    /timeout and pool/,
  );
  const tuning = readDatabaseConfig({
    MONGODB_URI: local,
    MONGODB_CONNECT_TIMEOUT_MS: "2500",
    MONGODB_SOCKET_TIMEOUT_MS: "6000",
    MONGODB_MIN_POOL_SIZE: "1",
    MONGODB_MAX_POOL_SIZE: "3",
  });
  assert.deepEqual(tuning.options, {
    connectTimeoutMS: 2500,
    serverSelectionTimeoutMS: 2500,
    socketTimeoutMS: 6000,
    waitQueueTimeoutMS: 2500,
    minPoolSize: 1,
    maxPoolSize: 3,
  });
});

test(
  "a standalone MongoDB server is rejected before any collections are created",
  { timeout: 60_000 },
  async () => {
    const mongo = await MongoMemoryServer.create({ binary });
    try {
      const uri = mongo.getUri("stsms_standalone_test");
      await assert.rejects(connectDatabase(uri), /replica set/);
      assert.equal(databaseReady(), false);
      const client = await new mongoose.mongo.MongoClient(uri).connect();
      try {
        assert.deepEqual(await client.db().listCollections().toArray(), []);
      } finally {
        await client.close();
      }
    } finally {
      await mongoose.disconnect();
      await mongo.stop();
    }
  },
);

test(
  "read-only probe leaves collections empty and the API recovers after a replica set restart",
  { timeout: 70_000 },
  async () => {
    const mongo = await MongoMemoryReplSet.create({
      binary,
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    try {
      const uri = mongo.getUri("stsms_db_test");
      const probe = await connectDatabase(uri, { verifyOnly: true });
      assert.deepEqual(await probe.db.listCollections().toArray(), []);
      await mongoose.disconnect();

      const database = readDatabaseConfig({
        MONGODB_TARGET: "local",
        MONGODB_LOCAL_URI: uri,
      });
      database.options.heartbeatFrequencyMS = 1000;
      const logs = [];
      const logger = {
        info: (message) => logs.push(message),
        warn: (message) => logs.push(message),
      };
      const connection = await connectDatabase(database, { logger });
      assert.ok(
        (await connection.db.collection("users").indexes()).some(
          (index) => index.key.username === 1 && index.unique,
        ),
      );
      await assert.rejects(connectDatabase(database), /already open/);
      const app = request(
        createApp({
          origin: "http://localhost:5173",
          jwtSecret: randomBytes(32).toString("hex"),
        }),
      );
      assert.equal((await app.get("/api/v1/health")).status, 200);
      await mongo.stop({ doCleanup: false });
      await waitFor(() => !databaseReady());
      assert.equal((await app.get("/api/v1/health")).status, 503);
      assert.equal(
        (await app.get("/api/v1/students")).body.error.code,
        "DATABASE_UNAVAILABLE",
      );
      await mongo.start();
      await waitFor(databaseReady);
      assert.equal((await app.get("/api/v1/health")).status, 200);
      assert.equal((await app.get("/api/v1/students")).status, 401);
      assert.ok(logs.some((message) => message.endsWith("disconnected.")));
      assert.ok(logs.some((message) => message.endsWith("reconnected.")));
      assert.ok(logs.every((message) => !message.includes("mongodb://")));
    } finally {
      await mongoose.disconnect();
      await mongo.stop();
    }
  },
);
