import {
  User,
  Class,
  Subject,
  Attendance,
  Fee,
  Payment,
  Examination,
  Announcement,
} from "../models/index.js";
import { allowedClassIds, classScope, studentScope, same } from "./access.js";
import { publicUser } from "./auth/service.js";
import { rankExamResults } from "./academic/ranking.js";
import { fail } from "../utils/errors.js";
import { instituteToday } from "../utils/dates.js";
import { accountImageUrl, imageUrl } from "./profile-image/storage.js";
import { defaultAvatarName } from "./profile-image/defaults.js";
import { recordPhotoUrl } from "./people/student-record.js";
export const serialize = (doc) => {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  const { _id, __v, passwordHash, tokenHash, fingerprint, ...rest } = obj;
  return { id: String(_id), ...rest };
};
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export async function queryResource(resource, actor, q = {}, recordId) {
  let Model,
    filter = {},
    projection;
  const classIds = await allowedClassIds(actor);
  if (q.class && !classIds.some((id) => same(id, q.class)))
    fail(404, "NOT_FOUND", "Class not found or not accessible.");
  if (actor.role === "student" && q.student && q.student !== actor.id)
    fail(404, "NOT_FOUND", "Student not found or not accessible.");
  switch (resource) {
    case "users":
      if (actor.role !== "admin")
        fail(403, "FORBIDDEN", "Administrator access required.");
      Model = User;
      if (q.role) filter.role = q.role;
      break;
    case "students":
      Model = User;
      filter = { role: "student", ...(await studentScope(actor)) };
      break;
    case "teachers":
      Model = User;
      filter.role = "teacher";
      if (actor.role === "teacher") filter._id = actor.id;
      if (actor.role === "student")
        filter._id = {
          $in: (await Class.find({ _id: { $in: classIds } })).map(
            (c) => c.teacher,
          ),
        };
      break;
    case "subjects":
      Model = Subject;
      if (actor.role !== "admin")
        filter._id = {
          $in: (await Class.find({ _id: { $in: classIds } })).map(
            (c) => c.subject,
          ),
        };
      break;
    case "classes":
      Model = Class;
      filter = await classScope(actor);
      if (q.class) filter._id = q.class;
      break;
    case "attendance":
      Model = Attendance;
      filter.class = q.class || { $in: classIds };
      if (actor.role === "student") filter["entries.student"] = actor.id;
      break;
    case "fees":
    case "payments":
      if (actor.role === "teacher")
        fail(403, "FORBIDDEN", "Financial records are restricted.");
      Model = resource === "fees" ? Fee : Payment;
      if (actor.role === "student") filter.student = actor.id;
      else if (q.student) filter.student = q.student;
      if (q.class) filter.class = q.class;
      break;
    case "examinations":
      Model = Examination;
      filter.class = q.class || { $in: classIds };
      if (actor.role === "student") filter.published = true;
      break;
    case "announcements": {
      Model = Announcement;
      if (actor.role !== "admin") {
        const today = instituteToday();
        filter = {
          date: { $lte: today },
          $and: [
            {
              $or: [
                { expiry: { $exists: false } },
                { expiry: { $gte: today } },
              ],
            },
            {
              $or: [
                { audience: "All" },
                {
                  audience: actor.role === "student" ? "Students" : "Teachers",
                },
                { audience: "Class", class: { $in: classIds } },
              ],
            },
          ],
        };
      }
      break;
    }
    default:
      fail(404, "NOT_FOUND", "Resource not found.");
  }
  if (Model === User) {
    if (q.status) filter.status = q.status;
    if (q.student && resource === "students")
      filter.$and = [{ _id: q.student }];
  }
  if (resource === "students" && q.class) {
    const roster = await Class.findById(q.class).select("students");
    (filter.$and ??= []).push({ _id: { $in: roster.students } });
  }
  if (q.student && ["attendance", "examinations"].includes(resource)) {
    const allowed = await User.exists({
      role: "student",
      ...(await studentScope(actor)),
      $and: [{ _id: q.student }],
    });
    if (!allowed)
      fail(404, "NOT_FOUND", "Student not found or not accessible.");
    filter[resource === "attendance" ? "entries.student" : "results.student"] =
      q.student;
  }
  if (recordId) (filter.$and ??= []).push({ _id: recordId });
  if (q.q) {
    const names =
      Model === User
        ? actor.role === "teacher" && resource === "students"
          ? ["profile.name"]
          : ["username", "profile.name", "profile.email"]
        : resource === "classes" || resource === "subjects"
          ? ["name", "code"]
          : resource === "announcements"
            ? ["title", "content"]
            : [];
    if (names.length)
      (filter.$and ??= []).push({
        $or: names.map((key) => ({
          [key]: new RegExp(escape(q.q), "i"),
        })),
      });
  }
  if (q.from || q.to) {
    const key =
      resource === "fees"
        ? "dueDate"
        : ["attendance", "payments", "examinations", "announcements"].includes(
              resource,
            )
          ? "date"
          : "createdAt";
    (filter.$and ??= []).push({
      [key]: {
        ...(q.from ? { $gte: q.from } : {}),
        ...(q.to
          ? {
              $lte:
                key === "createdAt" ? new Date(q.to + "T23:59:59.999Z") : q.to,
            }
          : {}),
      },
    });
  }
  const total = await Model.countDocuments(filter);
  const page = q.page || 1,
    limit = q.limit || 50;
  const records = await Model.find(filter, projection)
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit);
  const data = records.map((record) => {
    if (Model === User) {
      if (actor.role === "teacher" && resource === "students")
        return {
          id: String(record._id),
          role: record.role,
          status: record.status,
          defaultAvatar: defaultAvatarName(record.role, record.profile.gender),
          profileImageUrl: imageUrl(record.profileImage)
            ? recordPhotoUrl(record._id, record.updatedAt)
            : null,
          profile: {
            name: record.profile.name,
            grade: record.profile.grade,
            medium: record.profile.medium,
          },
        };
      if (actor.role === "student" && resource === "teachers")
        return {
          id: String(record._id),
          role: record.role,
          defaultAvatar: defaultAvatarName(record.role, record.profile.gender),
          profile: {
            name: record.profile.name,
            email: record.profile.email,
            phone: record.profile.phone,
            specialisation: record.profile.specialisation,
          },
        };
      const user = publicUser(record);
      if (actor.role === "admin" && user.id !== actor.id)
        user.profileImageUrl = accountImageUrl(user.id, record.profileImage);
      return user;
    }
    const out = serialize(record);
    if (q.student && resource === "attendance")
      out.entries = out.entries.filter((e) => same(e.student, q.student));
    if (resource === "examinations") {
      const rankedCount = out.results.length;
      if (out.published) out.results = rankExamResults(out.results);
      const student = actor.role === "student" ? actor.id : q.student;
      if (student)
        out.results = out.results.filter((result) =>
          same(result.student, student),
        );
      if (out.published && (actor.role !== "student" || out.results.length))
        out.rankedCount = rankedCount;
    }
    if (actor.role === "student") {
      if (resource === "classes") {
        out.enrolledCount = out.students.length;
        delete out.students;
      }
      if (resource === "attendance") {
        out.entries = out.entries.filter((e) => same(e.student, actor.id));
        delete out.recordedBy;
      }
      delete out.createdBy;
      delete out.recordedBy;
      delete out.idempotencyKey;
    }
    return out;
  });
  return {
    data,
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  };
}
export async function readResource(resource, actor, id) {
  const result = await queryResource(resource, actor, { limit: 1 }, id);
  if (result.data[0]) return result.data[0];
  fail(404, "NOT_FOUND", "Record not found or not accessible.");
}
export async function dashboard(actor) {
  const resources = [
    "students",
    "teachers",
    "classes",
    "attendance",
    "examinations",
    ...(actor.role !== "teacher" ? ["fees", "payments"] : []),
  ];
  const result = {};
  for (const resource of resources) {
    let rows = [],
      page = 1;
    for (;;) {
      const r = await queryResource(resource, actor, { page, limit: 100 });
      rows.push(...r.data);
      if (page >= r.meta.pages) break;
      page++;
    }
    result[resource] = rows;
  }
  const entries = result.attendance.flatMap((a) => a.entries);
  const marks = result.examinations.flatMap((e) =>
    e.results.map((r) => ({ mark: r.mark, maxMarks: e.maxMarks })),
  );
  return {
    students: result.students.length,
    teachers: result.teachers.length,
    classes: result.classes.length,
    attendance: {
      recorded: entries.length,
      present: entries.filter((e) => e.status === "Present").length,
      absent: entries.filter((e) => e.status === "Absent").length,
      late: entries.filter((e) => e.status === "Late").length,
    },
    examinations: result.examinations.length,
    results: marks.length,
    ...(actor.role !== "teacher"
      ? {
          finance: {
            assessedMinor: result.fees.reduce((n, f) => n + f.amountMinor, 0),
            collectedMinor: result.payments.reduce(
              (n, p) => n + p.amountMinor,
              0,
            ),
            outstandingMinor: result.fees.reduce(
              (n, f) => n + f.amountMinor - f.paidMinor,
              0,
            ),
          },
        }
      : {}),
  };
}
