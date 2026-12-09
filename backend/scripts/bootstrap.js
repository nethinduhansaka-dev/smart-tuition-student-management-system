import mongoose from "mongoose";
import { readConfig } from "../src/config/env.js";
import { connectDatabase } from "../src/config/database.js";
import { User } from "../src/models/index.js";
import { createUser } from "../src/validators/index.js";
import { createAccount } from "../src/modules/people/service.js";
try {
  await connectDatabase(readConfig().database);
  if (await User.exists({ role: "admin" }))
    throw new Error("Administrator already exists; bootstrap is disabled.");
  const e = process.env;
  const value = createUser.parse({
    username: e.BOOTSTRAP_USERNAME,
    password: e.BOOTSTRAP_PASSWORD,
    role: "admin",
    profile: {
      name: e.BOOTSTRAP_NAME,
      email: e.BOOTSTRAP_EMAIL,
      phone: e.BOOTSTRAP_PHONE,
      gender: e.BOOTSTRAP_GENDER,
    },
  });
  await createAccount(value);
  console.log("Administrator created. Remove BOOTSTRAP_PASSWORD from .env.");
} catch (error) {
  console.error(
    error.name === "ZodError"
      ? "Check the BOOTSTRAP fields in .env (password: 12–128 characters)."
      : error.message.startsWith("Administrator")
        ? error.message
        : "Bootstrap failed. Check configuration and database access.",
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
