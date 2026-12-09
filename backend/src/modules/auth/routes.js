import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { authenticate } from "../../middleware/auth.js";
import { validate, login, changePassword } from "../../validators/index.js";
import { authController } from "./controller.js";
export function authRoutes(config) {
  const router = Router();
  const c = authController(config);
  router.post(
    "/login",
    rateLimit({
      windowMs: 15 * 60000,
      limit: 10,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        error: {
          code: "RATE_LIMIT",
          message: "Too many login attempts. Please try again later.",
        },
      },
    }),
    validate(login),
    c.login,
  );
  router.get("/me", authenticate, c.me);
  router.post(
    "/refresh",
    rateLimit({
      windowMs: 60_000,
      limit: 60,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        error: {
          code: "RATE_LIMIT",
          message: "Too many refresh requests. Try again in a minute.",
        },
      },
    }),
    c.refresh,
  );
  router.post("/logout", c.logout);
  router.post("/password", authenticate, validate(changePassword), c.password);
  return router;
}
