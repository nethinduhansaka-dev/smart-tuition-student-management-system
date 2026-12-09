import { Class, User } from "../models/index.js";
import { fail } from "../utils/errors.js";
export const same = (a, b) => String(a) === String(b);
export async function classScope(user) {
  if (user.role === "admin") return {};
  return user.role === "teacher" ? { teacher: user.id } : { students: user.id };
}
export async function allowedClassIds(user) {
  return (await Class.find(await classScope(user)).select("_id")).map(
    (c) => c._id,
  );
}
export async function requireClass(user, id, session, write = false) {
  const c = await Class.findOne({
    _id: id,
    ...(await classScope(user)),
  }).session(session || null);
  if (!c) fail(404, "NOT_FOUND", "Class not found or not accessible.");
  if (write && c.status !== "Active")
    fail(409, "INACTIVE_CLASS", "This class is inactive.");
  return c;
}
export async function touchClass(user, id, session) {
  const c = await requireClass(user, id, session, true);
  // Shared document write serializes roster/assignment changes with dependent writes.
  await Class.updateOne({ _id: c._id }, { $inc: { revision: 1 } }, { session });
  return c;
}
export async function activeUser(id, role, session) {
  const user = await User.findOne({ _id: id, role, status: "Active" }).session(
    session || null,
  );
  if (!user) fail(422, "INVALID_REFERENCE", `Select an active ${role}.`);
  return user;
}
export function requireEnrolled(c, ids) {
  if (ids.some((id) => !c.students.some((s) => same(s, id))))
    fail(
      422,
      "NOT_ENROLLED",
      "Every student must be enrolled in the selected class.",
    );
}
export async function studentScope(user) {
  if (user.role === "admin") return {};
  if (user.role === "student") return { _id: user.id };
  const classes = await Class.find(await classScope(user)).select("students");
  return { _id: { $in: classes.flatMap((c) => c.students) } };
}
