import mongoose from "mongoose";
import { readConfig } from "./config/env.js";
import { connectDatabase } from "./config/database.js";
import { createApp } from "./app.js";
try {
  const config = readConfig();
  await connectDatabase(config.mongoUri);
  const server = createApp(config).listen(config.port, () =>
    console.log(`STSMS API listening on port ${config.port}`),
  );
  const stop = () =>
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
} catch (error) {
  console.error(
    "Startup failed. Check environment variables, Atlas network access, database credentials and replica-set support.",
    error.name,
  );
  process.exitCode = 1;
}
