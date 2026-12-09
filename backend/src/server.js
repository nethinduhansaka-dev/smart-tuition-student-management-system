import { once } from "node:events";
import mongoose from "mongoose";
import { readConfig } from "./config/env.js";
import { connectDatabase, databaseErrorMessage } from "./config/database.js";
import { createApp } from "./app.js";

try {
  const config = readConfig();
  await connectDatabase(config.database, { logger: console });
  const server = createApp(config).listen(config.port);
  await once(server, "listening");
  console.log(`STSMS API listening on port ${config.port}.`);

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    try {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await mongoose.disconnect();
    } catch {
      console.error("Unable to close all STSMS connections cleanly.");
      process.exitCode = 1;
    }
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
} catch (error) {
  const message =
    error.name === "ZodError"
      ? "Check the backend environment settings."
      : error.code === "EADDRINUSE"
        ? "The backend port is already in use."
        : databaseErrorMessage(error);
  console.error("STSMS startup failed.", message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
}
