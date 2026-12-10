import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { roles } from "../../middleware/auth.js";
import { fail } from "../../utils/errors.js";
import {
  id,
  paymentSlip,
  paymentSlipQuery,
  paymentSlipReview,
  validate,
} from "../../validators/index.js";
import {
  listSlips,
  MAX_SLIP_BYTES,
  readSlipEvidence,
  reviewSlip,
  submitSlip,
} from "./slips.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_SLIP_BYTES,
    files: 1,
    fields: 5,
    parts: 7,
    fieldSize: 256,
    fieldNestingDepth: 0,
  },
}).single("slip");

function parseUpload(req, res, next) {
  if (!req.is("multipart/form-data"))
    fail(415, "CONTENT_TYPE", "Use a multipart form to upload a payment slip.");
  upload(req, res, (error) => {
    if (!error) return next();
    if (error.code === "LIMIT_FILE_SIZE")
      return res.status(413).json({
        error: {
          code: "SLIP_TOO_LARGE",
          message: "Choose a slip image smaller than 4 MB.",
        },
      });
    return res.status(400).json({
      error: {
        code: "INVALID_SLIP_UPLOAD",
        message: "Send one payment-slip image and its transfer details.",
      },
    });
  });
}

export function paymentSlipRoutes() {
  const router = Router();
  router.use(roles("student", "admin"));
  router.param("id", (_req, _res, next, value) => {
    id.parse(value);
    next();
  });
  router.get("/", validate(paymentSlipQuery, "query"), async (req, res) => {
    res.json(await listSlips(req.user, req.validated.query));
  });
  router.post(
    "/",
    roles("student"),
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 20,
      keyGenerator: (req) => req.user.id,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        error: {
          code: "SLIP_RATE_LIMIT",
          message: "Too many slip uploads. Try again in a few minutes.",
        },
      },
    }),
    parseUpload,
    validate(paymentSlip),
    async (req, res) => {
      const { slip, created } = await submitSlip(
        req.user,
        req.validated.body,
        req.file,
      );
      res.status(created ? 201 : 200).json({ data: slip });
    },
  );
  router.get("/:id/evidence", async (req, res) => {
    const bytes = await readSlipEvidence(req.user, req.params.id);
    res
      .type("image/webp")
      .set("Content-Disposition", 'inline; filename="payment-slip.webp"')
      .send(bytes);
  });
  router.patch(
    "/:id/review",
    roles("admin"),
    validate(paymentSlipReview),
    async (req, res) => {
      res.json({
        data: await reviewSlip(req.user, req.params.id, req.validated.body),
      });
    },
  );
  return router;
}
