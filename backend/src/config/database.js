import mongoose from "mongoose";
import { z } from "zod";
import { models } from "../models/index.js";

const uriKeys = { local: "MONGODB_LOCAL_URI", atlas: "MONGODB_ATLAS_URI" };
const loopback = new Set(["127.0.0.1", "localhost", "::1"]);
const systemDatabases = new Set(["admin", "config", "local"]);
const insecureTlsOptions = new Set([
  "tlsinsecure",
  "tlsallowinvalidcertificates",
  "tlsallowinvalidhostnames",
]);
const optionsSchema = z
  .object({
    MONGODB_CONNECT_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(500)
      .max(60_000)
      .default(10_000),
    MONGODB_SOCKET_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(300_000)
      .default(60_000),
    MONGODB_MIN_POOL_SIZE: z.coerce.number().int().min(0).max(20).default(0),
    MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
  })
  .refine((env) => env.MONGODB_MIN_POOL_SIZE <= env.MONGODB_MAX_POOL_SIZE, {
    message: "MONGODB_MIN_POOL_SIZE must be at most MONGODB_MAX_POOL_SIZE.",
  });

class DatabaseConfigurationError extends Error {}
class DatabaseTopologyError extends Error {}

function resolveDatabaseURI(uri, key, target) {
  // An explicit path keeps the driver from silently using its default database.
  const databasePath = /^mongodb(?:\+srv)?:\/\/[^/?#]+\/([^/?#]+)/.exec(
    uri || "",
  );
  if (!databasePath)
    throw new DatabaseConfigurationError(
      `${key} must contain a MongoDB URI with an explicit application database.`,
    );

  let driver;
  let databaseName;
  try {
    driver = new mongoose.mongo.MongoClient(uri).options;
    databaseName = decodeURIComponent(databasePath[1]);
  } catch {
    throw new DatabaseConfigurationError(
      `${key} is invalid. Check the connection string and URL-encode special characters in credentials.`,
    );
  }
  const query = new URLSearchParams(uri.split("?")[1]);
  if (
    [...query.keys()].some((name) => name.toLowerCase() === "dbname") ||
    databaseName !== driver.dbName ||
    systemDatabases.has(databaseName.toLowerCase())
  )
    throw new DatabaseConfigurationError(
      `${key} must select a single application database in its URI path.`,
    );

  const hosts = driver.srvHost
    ? [driver.srvHost]
    : driver.hosts.map((h) => h.host);
  const isLocal =
    !driver.srvHost && hosts.every((host) => loopback.has(host?.toLowerCase()));
  const isAtlas = hosts.every((host) =>
    host?.toLowerCase().endsWith(".mongodb.net"),
  );
  if (target === "local" && !isLocal)
    throw new DatabaseConfigurationError(
      "MONGODB_LOCAL_URI must use only loopback hosts.",
    );
  if (target === "atlas" && !isAtlas)
    throw new DatabaseConfigurationError(
      "MONGODB_ATLAS_URI must use the Atlas cluster hostname or member hostnames.",
    );
  const insecureTls = [...query].some(
    ([name, value]) =>
      insecureTlsOptions.has(name.toLowerCase()) &&
      value.toLowerCase() === "true",
  );
  if (
    isAtlas &&
    (!driver.tls || insecureTls || driver.rejectUnauthorized === false)
  )
    throw new DatabaseConfigurationError(
      "Atlas requires TLS with certificate and hostname verification.",
    );
  return {
    uri,
    target: target || (isLocal ? "local" : isAtlas ? "atlas" : "configured"),
  };
}

export function readDatabaseConfig(env = process.env) {
  const target = env.MONGODB_TARGET?.trim();
  if (target && !Object.hasOwn(uriKeys, target))
    throw new DatabaseConfigurationError(
      "MONGODB_TARGET must be local or atlas.",
    );
  if (!target && (env.MONGODB_LOCAL_URI || env.MONGODB_ATLAS_URI))
    throw new DatabaseConfigurationError(
      "Set MONGODB_TARGET to local or atlas when using target-specific connection strings.",
    );
  const key = target ? uriKeys[target] : "MONGODB_URI";
  const selected = resolveDatabaseURI(env[key]?.trim(), key, target);
  const values = optionsSchema.safeParse(env);
  if (!values.success)
    throw new DatabaseConfigurationError(
      "Check the MongoDB timeout and pool settings in the environment.",
    );

  const settings = values.data;
  return {
    ...selected,
    options: {
      connectTimeoutMS: settings.MONGODB_CONNECT_TIMEOUT_MS,
      serverSelectionTimeoutMS: settings.MONGODB_CONNECT_TIMEOUT_MS,
      socketTimeoutMS: settings.MONGODB_SOCKET_TIMEOUT_MS,
      waitQueueTimeoutMS: settings.MONGODB_CONNECT_TIMEOUT_MS,
      minPoolSize: settings.MONGODB_MIN_POOL_SIZE,
      maxPoolSize: settings.MONGODB_MAX_POOL_SIZE,
    },
  };
}

export function databaseReady() {
  return mongoose.connection.readyState === 1;
}

export function databaseUnavailable(error) {
  return [
    "MongoServerSelectionError",
    "MongooseServerSelectionError",
    "MongoNetworkError",
    "MongoNetworkTimeoutError",
    "MongoWaitQueueTimeoutError",
    "MongoTopologyClosedError",
  ].includes(error?.name);
}

export function databaseErrorMessage(error) {
  if (
    error instanceof DatabaseConfigurationError ||
    error instanceof DatabaseTopologyError
  )
    return error.message;
  if (error?.code === 18)
    return "MongoDB authentication failed. Check credentials and authentication database.";
  if (error?.code === 13)
    return "MongoDB access denied. Check the database user's permissions.";
  if (
    databaseUnavailable(error) ||
    ["ENOTFOUND", "ECONNREFUSED", "ESERVFAIL", "ETIMEOUT"].includes(error?.code)
  )
    return "MongoDB is unreachable. Check the local service or Atlas network access, DNS and replica-set settings.";
  return "MongoDB startup failed. Check the connection configuration and index permissions.";
}

export async function connectDatabase(
  settings,
  { verifyOnly = false, logger } = {},
) {
  // Callers with existing isolated test URIs can keep using the string argument.
  const { uri, target, options } =
    typeof settings === "string"
      ? readDatabaseConfig({ MONGODB_URI: settings })
      : settings;
  const connection = mongoose.connection;
  if (connection.readyState !== 0)
    throw new DatabaseConfigurationError(
      "A database connection is already open. Stop the API before switching targets.",
    );

  const handlers = {
    disconnected: () => logger?.warn(`MongoDB (${target}) disconnected.`),
    reconnected: () => logger?.info(`MongoDB (${target}) reconnected.`),
    error: () => logger?.warn(`MongoDB (${target}) connection error.`),
  };
  const detach = () => {
    for (const [event, handler] of Object.entries(handlers))
      connection.off(event, handler);
  };

  logger?.info(`Connecting to MongoDB (${target}).`);
  try {
    // Verify the destination before allowing Mongoose to create any schema metadata.
    await mongoose.connect(uri, {
      ...options,
      autoIndex: false,
      autoCreate: false,
      bufferCommands: false,
    });
    await connection.db.command({ ping: 1 });
    const hello = await connection.db.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== "isdbgrid")
      throw new DatabaseTopologyError(
        "MongoDB must be a replica set or a sharded cluster to support STSMS transactions.",
      );

    if (!verifyOnly) {
      for (const model of models) {
        try {
          await model.createCollection();
        } catch (error) {
          if (error.code !== 48) throw error; // Collection already exists.
        }
        await model.createIndexes();
      }
    }
    if (logger && !verifyOnly) {
      for (const [event, handler] of Object.entries(handlers))
        connection.on(event, handler);
      connection.once("close", detach);
    }
    logger?.info(
      `MongoDB (${target}) ready${verifyOnly ? " (connectivity check)" : ""}.`,
    );
    return connection;
  } catch (error) {
    detach();
    await mongoose.disconnect().catch(() => {});
    throw error;
  }
}
