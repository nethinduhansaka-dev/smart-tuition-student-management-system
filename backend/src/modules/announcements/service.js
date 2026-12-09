import mongoose from "mongoose";
import { Announcement } from "../../models/index.js";
import { touchClass } from "../access.js";
import { fail } from "../../utils/errors.js";
export async function deleteAnnouncement(id) {
  if (!(await Announcement.findByIdAndDelete(id)))
    fail(404, "NOT_FOUND", "Announcement not found.");
  return { deleted: true };
}
export async function saveAnnouncement(actor, values, id) {
  return mongoose.connection.transaction(async (session) => {
    if (actor.role === "teacher" && values.audience !== "Class")
      fail(403, "FORBIDDEN", "Teachers may publish only to assigned classes.");
    if (values.class) await touchClass(actor, values.class, session);
    if (!id)
      return (
        await Announcement.create([{ ...values, author: actor.id }], {
          session,
        })
      )[0];
    const old = await Announcement.findById(id).session(session);
    if (!old || (actor.role !== "admin" && String(old.author) !== actor.id))
      fail(404, "NOT_FOUND", "Announcement not found or not accessible.");
    if (actor.role === "teacher") await touchClass(actor, old.class, session);
    old.class = undefined;
    old.expiry = undefined;
    Object.assign(old, values);
    return old.save({ session });
  });
}
