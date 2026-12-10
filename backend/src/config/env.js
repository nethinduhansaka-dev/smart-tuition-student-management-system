import { z } from "zod";
import { instituteSettings } from "./institute.js";
import { readDatabaseConfig } from "./database.js";
export function readConfig(env = process.env) {
  const value = z
    .object({
      NODE_ENV: z
        .enum(["development", "test", "production"])
        .default("development"),
      PORT: z.coerce.number().int().min(1).max(65535).default(4000),
      FRONTEND_ORIGIN: z.string().url().default("http://localhost:5173"),
      SESSION_HOURS: z.coerce.number().int().min(1).max(24).default(8),
      JWT_SECRET: z.string().regex(/^[a-f\d]{64}$/i),
      JWT_ACCESS_MINUTES: z.coerce.number().int().min(5).max(15).default(10),
      PROFILE_IMAGE_DIR: z.string().trim().min(1).optional(),
    })
    .parse(env);
  const origin = new URL(value.FRONTEND_ORIGIN);
  if (origin.origin !== value.FRONTEND_ORIGIN)
    throw new Error(
      "FRONTEND_ORIGIN must be an origin without a path or trailing slash.",
    );
  if (value.NODE_ENV === "production" && origin.protocol !== "https:")
    throw new Error("Production requires an HTTPS frontend origin.");
  return {
    port: value.PORT,
    database: readDatabaseConfig(env),
    origin: value.FRONTEND_ORIGIN,
    production: value.NODE_ENV === "production",
    sessionHours: value.SESSION_HOURS,
    jwtSecret: value.JWT_SECRET,
    accessTokenMinutes: value.JWT_ACCESS_MINUTES,
    profileImageDirectory: value.PROFILE_IMAGE_DIR,
    institute: instituteSettings(env),
  };
}
