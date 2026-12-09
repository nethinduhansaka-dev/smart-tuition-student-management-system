import { createHash, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { User, Session } from "../../models/index.js";
import {
  hashPassword,
  legacyPasswordHash,
  verifyPassword,
} from "./passwords.js";
import { fail } from "../../utils/errors.js";
import { imageUrl } from "../profile-image/storage.js";

const tokenHash = (token) => createHash("sha256").update(token).digest("hex");
const refreshPattern = /^([a-f\d]{24})\.([a-f\d]{64})$/;
const exhausted = "usedTokenHashes.511";
const mintRefresh = (id) => `${id}.${randomBytes(32).toString("hex")}`;
const unavailable = () =>
  fail(401, "UNAUTHENTICATED", "Your session has ended. Please sign in again.");

export async function revokeSession(refresh, accessClaims, legacySession) {
  const refreshMatch = refreshPattern.exec(refresh);
  if (refreshMatch) {
    const hash = tokenHash(refresh);
    await Session.deleteOne({
      _id: refreshMatch[1],
      $or: [{ tokenHash: hash }, { usedTokenHashes: hash }],
    });
  }
  if (accessClaims)
    await Session.deleteOne({ _id: accessClaims.sid, user: accessClaims.sub });
  if (/^[a-f\d]{64}$/.test(legacySession || ""))
    await Session.deleteOne({
      tokenHash: tokenHash(legacySession),
      usedTokenHashes: { $exists: false },
    });
}

export const publicUser = (u) => ({
  id: String(u._id),
  username: u.username,
  role: u.role,
  status: u.status,
  profile: u.profile,
  profileImageUrl: imageUrl(u.profileImage),
  createdAt: u.createdAt,
  updatedAt: u.updatedAt,
});
let dummyHash;
export async function signIn({ username, password }, hours) {
  dummyHash ??= hashPassword(randomBytes(32).toString("hex"));
  const user = await User.findOne({ username }).select("+passwordHash");
  const valid = await verifyPassword(
    password,
    user?.passwordHash || (await dummyHash),
  );
  const invalid = () =>
    fail(401, "INVALID_CREDENTIALS", "Invalid username or password.");
  if (!valid || user?.status !== "Active") invalid();

  const passwordHash = legacyPasswordHash.test(user.passwordHash)
    ? await hashPassword(password)
    : user.passwordHash;
  const id = new mongoose.Types.ObjectId();
  const refresh = mintRefresh(id);
  const expiresAt = new Date(Date.now() + hours * 3600_000);
  const current = await mongoose.connection.transaction(async (transaction) => {
    // Serialize session creation with password changes and account deactivation.
    const updated = await User.findOneAndUpdate(
      { _id: user.id, status: "Active", passwordHash: user.passwordHash },
      { $set: { passwordHash, lastLoginSession: id } },
      { session: transaction, returnDocument: "after", timestamps: false },
    );
    if (!updated) invalid();
    await Session.create(
      [
        {
          _id: id,
          user: updated.id,
          tokenHash: tokenHash(refresh),
          usedTokenHashes: [],
          expiresAt,
        },
      ],
      { session: transaction },
    );
    return updated;
  });
  return { refresh, id, expiresAt, user: publicUser(current) };
}

export async function refreshSession(token) {
  const match = refreshPattern.exec(token);
  if (!match) unavailable();
  const id = match[1];
  const hash = tokenHash(token);
  const refresh = mintRefresh(id);
  const active = { _id: id, expiresAt: { $gt: new Date() } };
  const session = await Session.findOneAndUpdate(
    { ...active, tokenHash: hash, [exhausted]: { $exists: false } },
    {
      $set: { tokenHash: tokenHash(refresh) },
      $push: { usedTokenHashes: hash },
    },
    { returnDocument: "after" },
  );
  if (!session) {
    // Only a previously issued token, or the current token at its rotation limit,
    // can revoke this session. An unknown value cannot force another user out.
    await Session.deleteOne({
      ...active,
      $or: [
        { usedTokenHashes: hash },
        { tokenHash: hash, [exhausted]: { $exists: true } },
      ],
    });
    unavailable();
  }
  const user = await User.findOne({ _id: session.user, status: "Active" });
  if (!user) {
    await Session.deleteOne({ _id: id });
    unavailable();
  }
  return { refresh, id, expiresAt: session.expiresAt, user: publicUser(user) };
}

export async function changeOwnPassword(user, values) {
  const saved = await User.findById(user.id).select("+passwordHash");
  if (
    !saved ||
    !(await verifyPassword(values.currentPassword, saved.passwordHash))
  )
    fail(401, "INVALID_CREDENTIALS", "Current password is incorrect.");
  const newHash = await hashPassword(values.password);
  await mongoose.connection.transaction(async (session) => {
    const changed = await User.updateOne(
      { _id: user.id, passwordHash: saved.passwordHash },
      { passwordHash: newHash },
      { session },
    );
    if (!changed.modifiedCount)
      fail(
        409,
        "STALE_RECORD",
        "Password changed during this request. Please sign in again.",
      );
    await Session.deleteMany({ user: user.id }).session(session);
  });
}
