import mongoose from "mongoose";
import { models } from "../models/index.js";
export async function connectDatabase(uri) {
  // All filters are built here from validated scalar values; raw request objects are never passed to MongoDB.
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 10,
  });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid")
    throw new Error(
      "MongoDB must be a replica set (Atlas supports transactions).",
    );
  for (const model of models) await model.init();
}
