import express, { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { authenticate } from "../../middleware/auth.js";
import { ApiError, fail } from "../../utils/errors.js";
import {
  createImageStorage,
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  imageUrl,
} from "./storage.js";
import { saveProfileImage, removeProfileImage } from "./service.js";

const readUpload = express.raw({
  type: IMAGE_TYPES,
  limit: MAX_IMAGE_BYTES,
  inflate: false,
});
export const profileImageUpload = [
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    keyGenerator: (req) => req.user.id,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: {
        code: "IMAGE_RATE_LIMIT",
        message: "Too many photo uploads. Please try again later.",
      },
    },
  }),
  (req, res, next) => {
    if (!IMAGE_TYPES.includes(req.get("content-type")?.toLowerCase()))
      fail(415, "IMAGE_TYPE", "Choose a JPEG, PNG or WebP image.");
    next();
  },
  (req, res, next) =>
    readUpload(req, res, (error) =>
      next(
        error?.type === "entity.too.large"
          ? new ApiError(
              413,
              "IMAGE_TOO_LARGE",
              "Choose an image no larger than 5 MB.",
            )
          : error,
      ),
    ),
];

export async function sendProfileImage(storage, key, res) {
  let bytes;
  try {
    bytes = await storage.read(key);
  } catch (error) {
    if (error.code === "ENOENT")
      fail(404, "IMAGE_NOT_FOUND", "Profile photo is unavailable.");
    fail(
      503,
      "IMAGE_STORAGE",
      "The photo could not be loaded. Please try again.",
    );
  }
  res.type("image/webp").set("Content-Disposition", "inline").send(bytes);
}

export function profileImageRoutes(config) {
  const router = Router();
  const storage =
    config.imageStorage || createImageStorage(config.profileImageDirectory);
  router.use(authenticate);
  const noSelectors = (req, res, next) => {
    if (Object.keys(req.query).length)
      fail(
        422,
        "VALIDATION",
        "Profile photos do not accept user IDs or query fields.",
      );
    next();
  };
  router.post("/", noSelectors, profileImageUpload, async (req, res) => {
    res.json(
      await saveProfileImage(
        { _id: req.user.id, status: "Active" },
        storage,
        req.body,
        req.get("content-type").toLowerCase(),
      ),
    );
  });
  router.delete(
    "/",
    noSelectors,
    (req, res, next) => {
      if (req.body && Object.keys(req.body).length)
        fail(
          422,
          "VALIDATION",
          "Profile photos do not accept user IDs or body fields.",
        );
      next();
    },
    async (req, res) => res.json(await removeProfileImage(req.user, storage)),
  );
  router.get("/:key", noSelectors, async (req, res) => {
    if (
      !imageUrl(req.params.key) ||
      req.user.profileImageUrl !== imageUrl(req.params.key)
    )
      fail(404, "IMAGE_NOT_FOUND", "Profile photo is unavailable.");
    await sendProfileImage(storage, req.params.key, res);
  });
  return router;
}
