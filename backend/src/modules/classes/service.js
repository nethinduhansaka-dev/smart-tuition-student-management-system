import mongoose from "mongoose";
import { Class, Subject } from "../../models/index.js";
import { activeUser, touchClass } from "../access.js";
import { fail } from "../../utils/errors.js";
export async function saveClass(actor, values, id) {
  return mongoose.connection.transaction(async (session) => {
    if (!(await Subject.exists({ _id: values.subject }).session(session)))
      fail(422, "INVALID_REFERENCE", "Subject not found.");
    await activeUser(values.teacher, "teacher", session);
    for (const student of values.students)
      await activeUser(student, "student", session);
    if (!id) return (await Class.create([values], { session }))[0];
    const existing = await Class.findById(id).session(session);
    if (!existing) fail(404, "NOT_FOUND", "Class not found.");
    // Enrollment removal would orphan historical academic associations; retain existing roster.
    if (existing.students.some((s) => !values.students.includes(String(s))))
      fail(
        409,
        "ROSTER_REMOVAL",
        "Existing enrollments must be retained. Withdrawal policy is not configured.",
      );
    Object.assign(existing, values);
    existing.revision += 1;
    return existing.save({ session });
  });
}
export async function enroll(actor, classId, student) {
  return mongoose.connection.transaction(async (session) => {
    const c = await touchClass(actor, classId, session);
    await activeUser(student, "student", session);
    if (c.students.some((s) => String(s) === student))
      fail(409, "ALREADY_ENROLLED", "Student is already enrolled.");
    if (c.students.length >= c.capacity)
      fail(409, "CAPACITY", "Class capacity has been reached.");
    return Class.findByIdAndUpdate(
      classId,
      { $addToSet: { students: student } },
      { returnDocument: "after", session, runValidators: true },
    );
  });
}
