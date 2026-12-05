import mongoose from "mongoose";
import { readConfig } from "../src/config/env.js";
try {
  const config = readConfig();
  await mongoose.connect(config.mongoUri, {
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 10000,
  });
  await mongoose.connection.db.admin().command({ ping: 1 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid")
    throw new Error("REPLICA_SET_REQUIRED");
  console.log(
    "Database connection verified. Authentication, network access and transaction-capable topology are available. No application records were written.",
  );
} catch (error) {
  console.error(
    error.message === "REPLICA_SET_REQUIRED"
      ? "Database is reachable but requires replica-set support."
      : `Database verification failed (${error.name}). Check .env, Atlas network access and database-user permissions. Credentials and connection details are not logged.`,
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
