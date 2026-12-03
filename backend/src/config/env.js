import { z } from "zod";
import { instituteSettings } from "./institute.js";
export function readConfig(env = process.env) {
  const value = z
    .object({
      NODE_ENV: z
        .enum(["development", "test", "production"])
        .default("development"),
      PORT: z.coerce.number().int().min(1).max(65535).default(4000),
      MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//),
      FRONTEND_ORIGIN: z.string().url().default("http://localhost:5173"),
      SESSION_HOURS: z.coerce.number().int().min(1).max(24).default(8),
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
    mongoUri: value.MONGODB_URI,
    origin: value.FRONTEND_ORIGIN,
    production: value.NODE_ENV === "production",
    sessionHours: value.SESSION_HOURS,
    profileImageDirectory: value.PROFILE_IMAGE_DIR,
    institute: instituteSettings(env),
  };
}
