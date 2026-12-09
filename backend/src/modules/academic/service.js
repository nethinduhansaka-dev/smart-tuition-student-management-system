import mongoose from "mongoose";
import { Attendance, Examination } from "../../models/index.js";
import { touchClass, requireEnrolled } from "../access.js";
import { fail } from "../../utils/errors.js";
export async function recordAttendance(actor, values) {
  return mongoose.connection.transaction(async (session) => {
    const c = await touchClass(actor, values.class, session);
    requireEnrolled(
      c,
      values.entries.map((e) => e.student),
    );
    const previous = await Attendance.findOne({
      class: c._id,
      date: values.date,
    }).session(session);
    if (previous && values.revision !== previous.revision)
      fail(
        409,
        "STALE_RECORD",
        "Attendance has changed. Reload before saving.",
      );
    if (!previous && values.revision !== undefined)
      fail(
        409,
        "STALE_RECORD",
        "Attendance no longer matches the loaded record.",
      );
    if (!previous)
      return (
        await Attendance.create(
          [
            {
              class: c._id,
              date: values.date,
              entries: values.entries,
              recordedBy: actor.id,
            },
          ],
          { session },
        )
      )[0];
    previous.entries = values.entries;
    previous.recordedBy = actor.id;
    previous.revision += 1;
    return previous.save({ session });
  });
}
export async function createExam(actor, values) {
  return mongoose.connection.transaction(async (session) => {
    await touchClass(actor, values.class, session);
    return (await Examination.create([values], { session }))[0];
  });
}
export async function recordResults(actor, id, values) {
  return mongoose.connection.transaction(async (session) => {
    const exam = await Examination.findById(id).session(session);
    if (!exam) fail(404, "NOT_FOUND", "Examination not found.");
    const c = await touchClass(actor, exam.class, session);
    requireEnrolled(
      c,
      values.results.map((r) => r.student),
    );
    if (values.results.some((r) => r.mark > exam.maxMarks))
      fail(422, "MARK_RANGE", "A mark exceeds the examination maximum.");
    if (values.revision !== exam.revision)
      fail(409, "STALE_RECORD", "Results have changed. Reload before saving.");
    exam.results = values.results;
    exam.published = values.published;
    exam.revision += 1;
    return exam.save({ session });
  });
}
