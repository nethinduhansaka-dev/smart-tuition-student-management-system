import mongoose from "mongoose";
import {
  Attendance,
  Class,
  Examination,
  Fee,
  Payment,
  PaymentSlip,
  User,
} from "../../models/index.js";
import { fail } from "../../utils/errors.js";
import { instituteSettings } from "../../config/institute.js";
import { instituteToday } from "../../utils/dates.js";
import { imageKeyPattern, imageUrl } from "../profile-image/storage.js";
import { defaultAvatarName } from "../profile-image/defaults.js";

const recordUnavailable = () =>
  fail(
    404,
    "NOT_FOUND",
    "This student record is unavailable or outside your assigned classes.",
  );

const classesFor = (actor, student) => ({
  students: student,
  ...(actor.role === "teacher" ? { teacher: actor.id } : {}),
});

async function studentProfile(id) {
  const student = await User.findOne({ _id: id, role: "student" })
    .select("username status profile profileImage createdAt updatedAt")
    .lean();
  if (!student) recordUnavailable();
  return student;
}

const withId = ({ _id, ...fields }) => ({ id: String(_id), ...fields });

export function studentCardIdentity(student, origin) {
  return {
    student: student.profile?.name || student.username,
    registration: student.username,
    grade: student.profile?.grade,
    defaultAvatar: defaultAvatarName("student", student.profile?.gender),
    scanUrl: new URL(`/scan/${student.id}`, origin).href,
  };
}

export function recordPhotoUrl(id, updatedAt) {
  const version = new Date(updatedAt).getTime();
  return `/api/v1/students/${id}/record/photo${Number.isFinite(version) ? `?v=${version}` : ""}`;
}

export async function readStudentIdCard(actor, id, config) {
  if (actor.role !== "admin" && actor.id !== id.toLowerCase())
    recordUnavailable();
  const student = withId(await studentProfile(id));
  const { name, address, academicYear } =
    config.institute ?? instituteSettings();
  const photo = imageUrl(student.profileImage);
  return {
    ...studentCardIdentity(student, config.origin),
    institute: { name, address },
    academicYear: academicYear ?? null,
    issued: instituteToday(),
    photoUrl:
      photo && actor.role === "admin"
        ? recordPhotoUrl(student.id, student.updatedAt)
        : photo,
  };
}

export async function readStudentRecord(actor, id) {
  const groups = await Class.find(classesFor(actor, id))
    .select("code name subject teacher grade room day startTime endTime status")
    .populate("subject", "name")
    .populate("teacher", "profile.name")
    .sort({ name: 1 })
    .lean();
  if (actor.role === "teacher" && !groups.length) recordUnavailable();
  const student = await studentProfile(id);
  const studentId = new mongoose.Types.ObjectId(id);
  const academic =
    actor.role === "teacher"
      ? { class: { $in: groups.map((group) => group._id) } }
      : {};
  const [attendance, results, finance] = await Promise.all([
    Attendance.find({ ...academic, "entries.student": studentId })
      .select({
        class: 1,
        date: 1,
        entries: { $elemMatch: { student: studentId } },
      })
      .sort({ date: -1, _id: -1 })
      .lean(),
    Examination.find({ ...academic, "results.student": studentId })
      .select({
        class: 1,
        name: 1,
        date: 1,
        maxMarks: 1,
        published: 1,
        results: { $elemMatch: { student: studentId } },
      })
      .sort({ date: -1, _id: -1 })
      .lean(),
    actor.role === "admin" ? studentFinance(studentId) : null,
  ]);
  return {
    student: {
      id: String(student._id),
      username: student.username,
      status: student.status,
      profile: student.profile || {},
      createdAt: student.createdAt,
      updatedAt: student.updatedAt,
      photoUrl: imageKeyPattern.test(student.profileImage || "")
        ? recordPhotoUrl(student._id, student.updatedAt)
        : null,
    },
    classes: groups.map((group) => ({
      ...withId(group),
      subject: group.subject?.name,
      teacher: group.teacher?.profile?.name,
    })),
    attendance: attendance.map(({ _id, class: classId, date, entries }) => ({
      id: String(_id),
      class: String(classId),
      date,
      status: entries[0].status,
    })),
    results: results.map(
      ({
        _id,
        class: classId,
        name,
        date,
        maxMarks,
        published,
        results: marks,
      }) => ({
        id: String(_id),
        class: String(classId),
        name,
        date,
        maxMarks,
        published,
        mark: marks[0].mark,
      }),
    ),
    ...(finance ? { finance } : {}),
  };
}

async function studentFinance(student) {
  const [fees, payments, slips] = await Promise.all([
    Fee.find({ student })
      .select("class description amountMinor paidMinor dueDate")
      .sort({ dueDate: -1, _id: -1 })
      .lean(),
    Payment.find({ student })
      .select("class fee amountMinor date method reference")
      .sort({ date: -1, _id: -1 })
      .lean(),
    PaymentSlip.find({ student })
      .select(
        "class fee amountMinor date reference status reason payment reviewedAt",
      )
      .sort({ createdAt: -1, _id: -1 })
      .lean(),
  ]);
  return {
    fees: fees.map(withId),
    payments: payments.map(withId),
    slips: slips.map(withId),
  };
}

export async function readStudentRecordPhoto(actor, id, storage) {
  if (actor.role === "teacher" && !(await Class.exists(classesFor(actor, id))))
    recordUnavailable();
  const student = await studentProfile(id);
  if (!imageKeyPattern.test(student.profileImage || "")) recordUnavailable();
  try {
    return await storage.read(student.profileImage);
  } catch (error) {
    if (error.code === "ENOENT") recordUnavailable();
    throw error;
  }
}
