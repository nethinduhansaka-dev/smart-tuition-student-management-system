import mongoose from "mongoose";
import { createHash } from "node:crypto";
import { Fee, Payment } from "../../models/index.js";
import { touchClass, requireEnrolled, activeUser } from "../access.js";
import { fail } from "../../utils/errors.js";
export async function createFee(actor, values) {
  return mongoose.connection.transaction(async (session) => {
    const c = await touchClass(actor, values.class, session);
    requireEnrolled(c, [values.student]);
    await activeUser(values.student, "student", session);
    return (
      await Fee.create([{ ...values, createdBy: actor.id }], { session })
    )[0];
  });
}
export const paymentFingerprint = (actorId, values) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        actorId,
        values.fee,
        values.amountMinor,
        values.date,
        values.method,
        values.reference || "",
      ]),
    )
    .digest("hex");

export async function postPayment(actor, values, session) {
  const fee = await Fee.findById(values.fee).session(session);
  if (!fee) fail(422, "INVALID_REFERENCE", "Fee obligation not found.");
  if (fee.paidMinor + values.amountMinor > fee.amountMinor)
    fail(409, "OVERPAYMENT", "Payment exceeds the remaining fee obligation.");
  fee.paidMinor += values.amountMinor;
  await fee.save({ session });
  return (
    await Payment.create(
      [
        {
          ...values,
          student: fee.student,
          class: fee.class,
          recordedBy: actor.id,
          fingerprint: paymentFingerprint(actor.id, values),
        },
      ],
      { session },
    )
  )[0];
}

export async function recordPayment(actor, values) {
  const fingerprint = paymentFingerprint(actor.id, values);
  const replay = async () => {
    const existing = await Payment.findOne({
      idempotencyKey: values.idempotencyKey,
    }).select("+fingerprint");
    if (existing && existing.fingerprint !== fingerprint)
      fail(
        409,
        "IDEMPOTENCY_CONFLICT",
        "This submission key was already used for different payment details.",
      );
    return existing;
  };
  const previous = await replay();
  if (previous) return previous;
  try {
    return await mongoose.connection.transaction((session) =>
      postPayment(actor, values, session),
    );
  } catch (error) {
    const existing = await replay();
    if (existing) return existing;
    throw error;
  }
}
