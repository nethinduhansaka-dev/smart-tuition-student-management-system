import { MongoMemoryReplSet } from "mongodb-memory-server";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
const dbPath = resolve(".local-data/mongo");
await mkdir(dbPath, { recursive: true });
const mongo = await MongoMemoryReplSet.create({
  instanceOpts: [{ port: 27018, dbPath }],
  replSet: { count: 1, name: "stsms-dev", storageEngine: "wiredTiger" },
});
console.log(
  "Local development replica set: mongodb://127.0.0.1:27018/stsms?replicaSet=stsms-dev",
);
const stop = async () => {
  await mongo.stop({ doCleanup: false });
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
