import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import { authRoutes } from "./modules/auth/routes.js";
import { errorHandler, fail } from "./utils/errors.js";
import { resourceRoutes } from "./modules/routes.js";
import { profileImageRoutes } from "./modules/profile-image/routes.js";
export function createApp(config) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: config.origin,
      credentials: true,
      allowedHeaders: ["Content-Type", "X-STSMS-Request"],
    }),
  );
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use((req, res, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      if (
        req.get("origin") !== config.origin ||
        req.get("X-STSMS-Request") !== "1"
      )
        fail(403, "CSRF", "Request origin could not be verified.");
      if (
        (Number(req.get("content-length")) > 0 ||
          req.get("transfer-encoding")) &&
        !req.is("application/json") &&
        !(
          req.method === "POST" &&
          (req.path === "/api/v1/users/me/profile-image" ||
            /^\/api\/v1\/students\/[a-f\d]{24}\/record\/photo\/?$/i.test(
              req.path,
            ) ||
            /^\/api\/v1\/payment-slips\/?$/.test(req.path))
        )
      )
        fail(415, "CONTENT_TYPE", "Use application/json.");
    }
    next();
  });
  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());
  app.get("/api/v1/health", (req, res) =>
    res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({
      data: {
        status: mongoose.connection.readyState === 1 ? "ok" : "unavailable",
      },
    }),
  );
  app.use("/api/v1/auth", authRoutes(config));
  app.use("/api/v1/users/me/profile-image", profileImageRoutes(config));
  app.use("/api/v1", resourceRoutes(config));
  app.use((req, res) => fail(404, "NOT_FOUND", "Endpoint not found."));
  app.use(errorHandler);
  return app;
}
