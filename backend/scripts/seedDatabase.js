import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { readConfig } from "../src/config/env.js";
import { connectDatabase } from "../src/config/database.js";
import { User } from "../src/models/index.js";
import { hashPassword } from "../src/modules/auth/passwords.js";
import { buildDemoData, demoAdminId, demoAdminUsername } from "./seed-data.js";

const localUri = "mongodb://127.0.0.1:27018/stsms?replicaSet=stsms-dev";

class SeedError extends Error {}

async function demoExists(session) {
  const marker = await User.findById(demoAdminId).session(session).lean();
  if (!marker) return false;
  if (marker.username !== demoAdminUsername || marker.role !== "admin") {
    throw new SeedError("The demo seed ID is already used by another account.");
  }
  return true;
}

async function seed() {
  const config = readConfig();
  if (config.production || config.mongoUri !== localUri) {
    throw new SeedError(
      "The demo seed requires the project's local development replica set on port 27018.",
    );
  }
  await connectDatabase(config.mongoUri);
  if (await demoExists(null)) return null;

  const password = process.env.STSMS_DEMO_PASSWORD;
  if (
    password !== undefined &&
    (password.length < 12 || password.length > 128)
  ) {
    throw new SeedError("STSMS_DEMO_PASSWORD must contain 12–128 characters.");
  }
  const participantHash = await hashPassword(
    password ?? randomBytes(32).toString("hex"),
  );
  const adminHash = await hashPassword(randomBytes(32).toString("hex"));

  try {
    return await mongoose.connection.transaction(async (session) => {
      if (await demoExists(session)) return null;
      const batches = buildDemoData({ adminHash, participantHash });
      const inserted = {};
      for (const [model, rows] of batches) {
        const records = await model.insertMany(rows, { session });
        inserted[model.collection.name] = records.length;
      }
      return inserted;
    });
  } catch (error) {
    // A simultaneous seed may have committed while this transaction inserted its marker.
    if (error.code === 11000 && (await demoExists(null))) return null;
    if (error.code === 11000) {
      throw new SeedError(
        "A demo identifier conflicts with an existing record. The seed transaction was rolled back.",
      );
    }
    throw error;
  }
}

try {
  const inserted = await seed();
  if (inserted) {
    console.log("Demo data committed to the local MongoDB replica set.");
    console.table(inserted);
  } else {
    console.log("Demo data is already seeded. No records inserted.");
  }
} catch (error) {
  console.error(
    error instanceof SeedError
      ? error.message
      : `Demo seed failed (${error.name}).`,
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
