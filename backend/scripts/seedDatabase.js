import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { readConfig } from "../src/config/env.js";
import { connectDatabase } from "../src/config/database.js";
import { User } from "../src/models/index.js";
import { hashPassword } from "../src/modules/auth/passwords.js";
import {
  additionalDemoStudentIds,
  buildDemoData,
  demoAdminId,
  demoAdminUsername,
} from "./seed-data.js";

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
  if (config.production || config.database.target !== "local")
    throw new SeedError(
      "The demo seed runs only against local development MongoDB.",
    );
  const target = new URL(config.database.uri);
  if (
    target.protocol !== "mongodb:" ||
    !["127.0.0.1", "localhost"].includes(target.hostname) ||
    !["", "27017", "27018"].includes(target.port) ||
    target.pathname !== "/stsms" ||
    target.searchParams.get("replicaSet") !== "stsms-dev"
  ) {
    throw new SeedError(
      "The demo seed requires the local stsms development database on replica set stsms-dev (port 27017 or 27018).",
    );
  }
  await connectDatabase(config.database);
  if (
    (await demoExists(null)) &&
    (await User.countDocuments({
      _id: { $in: additionalDemoStudentIds },
      role: "student",
    })) === additionalDemoStudentIds.length
  )
    return null;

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
      const batches = buildDemoData({ adminHash, participantHash });
      if (await demoExists(session)) {
        // Extend the original 160-account seed without rewriting its existing records.
        const existing = await User.find({
          _id: { $in: additionalDemoStudentIds },
        })
          .select("_id username role")
          .session(session)
          .lean();
        const byId = new Map(existing.map((row) => [String(row._id), row]));
        const extension = new Set(additionalDemoStudentIds);
        const accountRows = batches.find(([model]) => model === User)[1];
        const missing = accountRows.filter((row) => {
          if (!extension.has(row._id)) return false;
          const found = byId.get(row._id);
          if (!found) return true;
          if (found.username !== row.username || found.role !== "student")
            throw new SeedError(
              "A demo student ID is already used by another account.",
            );
          return false;
        });
        if (!missing.length) return null;
        const students = await User.insertMany(missing, { session });
        return { [User.collection.name]: students.length };
      }
      const inserted = {};
      for (const [model, rows] of batches) {
        const records = await model.insertMany(rows, { session });
        inserted[model.collection.name] = records.length;
      }
      return inserted;
    });
  } catch (error) {
    // A simultaneous seed may have committed while this transaction inserted its marker.
    if (
      error.code === 11000 &&
      (await demoExists(null)) &&
      (await User.countDocuments({
        _id: { $in: additionalDemoStudentIds },
        role: "student",
      })) === additionalDemoStudentIds.length
    )
      return null;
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
