import { createHash, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import sharp from "sharp";
import { Fee, Payment, PaymentSlip } from "../../models/index.js";
import { fail } from "../../utils/errors.js";
import { postPayment } from "./service.js";

export const MAX_SLIP_BYTES = 4 * 1024 * 1024;
const formats = new Map([
  ["image/jpeg", "jpeg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

function publicSlip(slip) {
  return {
    id: String(slip._id),
    student: String(slip.student),
    fee: String(slip.fee),
    class: String(slip.class),
    date: slip.date,
    amountMinor: slip.amountMinor,
    reference: slip.reference,
    status: slip.status,
    reason: slip.reason,
    payment: slip.payment ? String(slip.payment) : undefined,
    createdAt: slip.createdAt,
    reviewedAt: slip.reviewedAt,
  };
}

const scope = (actor) =>
  actor.role === "student" ? { student: actor.id } : {};
const recordedTransfer = (fee, reference) =>
  Payment.exists({ fee, method: "Bank Transfer", reference });

async function normalizeSlip(file) {
  try {
    const image = sharp(file.buffer, {
      limitInputPixels: 20_000_000,
      failOn: "warning",
    });
    const metadata = await image.metadata();
    if (
      metadata.format !== formats.get(file.mimetype) ||
      (metadata.pages || 1) !== 1
    )
      throw new Error("Unsupported image");
    const evidence = await image
      .rotate()
      .resize(3000, 3000, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 90 })
      .toBuffer();
    if (evidence.length <= MAX_SLIP_BYTES) return evidence;
  } catch {
    fail(
      422,
      "INVALID_SLIP_IMAGE",
      "Choose a readable JPEG, PNG or WebP image of the transfer slip.",
    );
  }
  fail(
    413,
    "SLIP_TOO_LARGE",
    "This slip is too large. Choose a smaller image.",
  );
}

export async function submitSlip(actor, values, file) {
  if (!file?.buffer.length || !formats.has(file.mimetype))
    fail(
      422,
      "SLIP_IMAGE_REQUIRED",
      "Attach a JPEG, PNG or WebP image of the transfer slip.",
    );
  const evidenceHash = createHash("sha256").update(file.buffer).digest("hex");
  const replay = async () => {
    const slip = await PaymentSlip.findOne({
      student: actor.id,
      submissionKey: values.submissionKey,
    }).select("+evidenceHash");
    if (!slip) return null;
    if (
      String(slip.fee) !== values.fee ||
      slip.amountMinor !== values.amountMinor ||
      slip.date !== values.date ||
      slip.reference !== values.reference ||
      slip.evidenceHash !== evidenceHash
    )
      fail(
        409,
        "IDEMPOTENCY_CONFLICT",
        "This submission key was already used for different slip details.",
      );
    return publicSlip(slip);
  };
  const previous = await replay();
  if (previous) return { slip: previous, created: false };

  const fee = await Fee.findOne({ _id: values.fee, student: actor.id });
  if (!fee) fail(404, "NOT_FOUND", "Fee obligation not found.");
  if (values.amountMinor > fee.amountMinor - fee.paidMinor)
    fail(
      409,
      "OVERPAYMENT",
      "The slip amount exceeds the remaining fee balance.",
    );
  if (await recordedTransfer(fee._id, values.reference))
    fail(
      409,
      "TRANSFER_ALREADY_RECORDED",
      "A bank transfer with this reference is already recorded for this fee.",
    );
  const evidence = await normalizeSlip(file);
  try {
    const slip = await PaymentSlip.create({
      ...values,
      student: actor.id,
      class: fee.class,
      evidence,
      evidenceHash,
    });
    return { slip: publicSlip(slip), created: true };
  } catch (error) {
    if (error.code !== 11000) throw error;
    const saved = await replay();
    if (saved) return { slip: saved, created: false };
    fail(
      409,
      "PENDING_SLIP",
      "A slip for this fee is already awaiting review.",
    );
  }
}

export async function listSlips(actor, { page, limit, status }) {
  const filter = { ...scope(actor), ...(status ? { status } : {}) };
  const [rows, total] = await Promise.all([
    PaymentSlip.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    PaymentSlip.countDocuments(filter),
  ]);
  return {
    data: rows.map(publicSlip),
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  };
}

export async function readSlipEvidence(actor, id) {
  const slip = await PaymentSlip.findOne({ _id: id, ...scope(actor) }).select(
    "+evidence",
  );
  if (!slip) fail(404, "NOT_FOUND", "Payment slip not found.");
  return Buffer.from(slip.evidence);
}

export async function reviewSlip(actor, id, { decision, reason }) {
  return mongoose.connection.transaction(async (session) => {
    const slip = await PaymentSlip.findById(id).session(session);
    if (!slip) fail(404, "NOT_FOUND", "Payment slip not found.");
    if (slip.status !== "Pending") {
      if (
        slip.status === decision &&
        (decision === "Approved" || slip.reason === reason)
      )
        return publicSlip(slip);
      fail(
        409,
        "SLIP_ALREADY_REVIEWED",
        "This slip has already been reviewed.",
      );
    }
    const update = {
      status: decision,
      reviewedBy: actor.id,
      reviewedAt: new Date(),
    };
    if (decision === "Approved") {
      const recorded = await recordedTransfer(slip.fee, slip.reference).session(
        session,
      );
      if (recorded)
        fail(
          409,
          "TRANSFER_ALREADY_RECORDED",
          "A bank transfer with this reference is already recorded for this fee.",
        );
      const payment = await postPayment(
        actor,
        {
          fee: String(slip.fee),
          amountMinor: slip.amountMinor,
          date: slip.date,
          method: "Bank Transfer",
          reference: slip.reference,
          idempotencyKey: randomUUID(),
        },
        session,
      );
      update.payment = payment._id;
    } else {
      update.reason = reason;
    }
    await PaymentSlip.updateOne(
      { _id: slip._id },
      { $set: update },
      { session, runValidators: true },
    );
    return publicSlip(Object.assign(slip, update));
  });
}
