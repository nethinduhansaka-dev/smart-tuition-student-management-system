import { User } from "../../models/index.js";
import { publicUser } from "../auth/service.js";
import { imageKeyPattern, normalizeImage } from "./storage.js";
import { fail } from "../../utils/errors.js";

async function cleanup(storage, key) {
  if (!key || !imageKeyPattern.test(key)) return false;
  try {
    await storage.remove(key);
    return false;
  } catch {
    console.warn("Profile image cleanup pending; detached file retained.");
    return true;
  }
}

export async function saveProfileImage(account, storage, bytes, mime) {
  const encoded = await normalizeImage(bytes, mime);
  const user = await User.findOne(account);
  if (!user) {
    if (account.role === "student")
      fail(404, "NOT_FOUND", "This student account is unavailable.");
    fail(401, "UNAUTHENTICATED", "Please sign in again.");
  }
  let key;
  try {
    key = await storage.write(encoded);
  } catch {
    fail(
      503,
      "IMAGE_STORAGE",
      "The photo could not be stored. Please try again.",
    );
  }
  let saved;
  try {
    saved = await User.findOneAndUpdate(
      {
        ...account,
        profileImage: user.profileImage || null,
      },
      { $set: { profileImage: key } },
      { returnDocument: "after", runValidators: true },
    );
  } catch {
    // A network error can occur after MongoDB committed. Never delete a possibly referenced file.
    try {
      const current = await User.findById(user._id).select("profileImage");
      if (current?.profileImage !== key) await cleanup(storage, key);
    } catch {
      console.warn(
        "Profile image reconciliation pending; uploaded file retained.",
      );
    }
    fail(
      503,
      "IMAGE_SAVE",
      "The photo update could not be confirmed. Refresh before retrying.",
    );
  }
  if (!saved) {
    await cleanup(storage, key);
    fail(
      409,
      "IMAGE_CHANGED",
      "The profile changed during upload. Refresh and try again.",
    );
  }
  const cleanupPending = await cleanup(storage, user.profileImage);
  return { data: publicUser(saved), meta: { cleanupPending } };
}

export async function removeProfileImage(actor, storage) {
  // Detach first: failed physical cleanup must never leave a broken database reference.
  const previous = await User.findOneAndUpdate(
    { _id: actor.id, status: "Active" },
    { $set: { profileImage: null } },
    { returnDocument: "before" },
  );
  if (!previous) fail(401, "UNAUTHENTICATED", "Please sign in again.");
  const cleanupPending = await cleanup(storage, previous.profileImage);
  previous.profileImage = null;
  return { data: publicUser(previous), meta: { cleanupPending } };
}
