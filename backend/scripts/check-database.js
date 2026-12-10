import mongoose from "mongoose";
import {
  connectDatabase,
  databaseErrorMessage,
  readDatabaseConfig,
} from "../src/config/database.js";

try {
  await connectDatabase(readDatabaseConfig(), {
    verifyOnly: true,
    logger: console,
  });
  console.log(
    "Database connection verified. Ping and transaction-capable topology checks passed.",
  );
} catch (error) {
  console.error("Database verification failed.", databaseErrorMessage(error));
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
