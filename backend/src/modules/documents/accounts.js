import sharp from "sharp";
import { createImageStorage } from "../profile-image/storage.js";
import { studentCardIdentity } from "../people/student-record.js";
import { fail } from "../../utils/errors.js";
import {
  classDetails,
  classTable,
  details,
  feeTable,
  inPeriod,
  person,
  recordDate,
  studentDetails,
  table,
  teacherDetails,
} from "./context.js";

const studentDirectory = (students) =>
  table(
    "Students",
    [
      ["Registration ID", 94],
      ["Student", "*"],
      ["Grade", 38],
      ["Registered", 67],
      ["Contact", 120],
      ["Status", 54],
    ],
    students.map((student) => [
      student.username,
      person(student),
      student.profile.grade,
      recordDate(student.createdAt),
      [student.profile.phone, student.profile.email].filter(Boolean).join("\n"),
      student.status,
    ]),
  );

const roster = (group, refs, registration) =>
  table(
    "Enrolled students",
    [
      ["Name", "*"],
      ...(registration ? [["Registration ID", 124]] : []),
      ["Grade", 55],
      ["Account status", 95],
    ],
    group.students
      .map((id) => refs.students.get(String(id)))
      .filter(Boolean)
      .map((student) => [
        person(student),
        ...(registration ? [student.username] : []),
        student.profile.grade,
        student.status,
      ]),
  );

export async function accountDocument(key, ctx, config) {
  const student = ctx.student;
  if (key === "student-id-card") {
    const photoKey = student.profileImageUrl?.split("/").at(-1);
    const storage =
      config.imageStorage || createImageStorage(config.profileImageDirectory);
    const photo =
      photoKey &&
      (await storage
        .read(photoKey)
        .then((bytes) =>
          sharp(bytes).resize(344, 424, { fit: "cover" }).png().toBuffer(),
        )
        .then((bytes) => `data:image/png;base64,${bytes.toString("base64")}`)
        .catch((error) => {
          if (error.code === "ENOENT") return undefined;
          throw error;
        }));
    return {
      identity: {
        ...studentCardIdentity(student, config.origin),
        photo,
      },
    };
  }
  const refs = await ctx.references();
  const subject = ctx.filters.subject;
  const role = ctx.actor.role;
  if (key === "student-directory") {
    const restrict = ctx.filters.class || ctx.filters.teacher || subject;
    const enrolled = new Set(
      (await ctx.groups()).flatMap((group) => group.students.map(String)),
    );
    const rows = [...refs.students.values()].filter(
      (student) =>
        (!ctx.student || student.id === ctx.student.id) &&
        (!restrict || enrolled.has(student.id)) &&
        inPeriod(recordDate(student.createdAt), ctx.filters),
    );
    return {
      metrics: [["Students", rows.length]],
      sections: [studentDirectory(rows)],
    };
  }
  if (key === "teacher-directory") {
    const tutors = new Set(
      (await ctx.groups()).map((group) => String(group.teacher)),
    );
    const rows = [...refs.teachers.values()].filter(
      (teacher) =>
        (!ctx.filters.teacher || teacher.id === ctx.filters.teacher) &&
        (!subject || tutors.has(teacher.id)),
    );
    return {
      metrics: [["Teachers", rows.length]],
      sections: [
        table(
          "Teachers",
          [
            ["Registration ID", 94],
            ["Teacher / qualification", "*"],
            ["Specialisation", 100],
            ["Contact", 125],
            ["Status", 55],
          ],
          rows.map((teacher) => [
            teacher.username,
            [person(teacher), teacher.profile.qualification]
              .filter(Boolean)
              .join("\n"),
            teacher.profile.specialisation,
            [teacher.profile.phone, teacher.profile.email]
              .filter(Boolean)
              .join("\n"),
            teacher.status,
          ]),
        ),
      ],
    };
  }
  if (key.startsWith("teacher-")) {
    const teacher = await ctx.read("teachers", ctx.filters.teacher);
    return {
      sections: [
        teacherDetails(teacher),
        classTable(await ctx.groups(), refs, "Assigned classes"),
      ],
    };
  }

  const groups = await ctx.groups({ enrolled: true });
  if (key === "enrollment-confirmation" && !groups.length)
    fail(
      404,
      "NOT_ENROLLED",
      "No current enrollment matches this student and class selection.",
    );
  const eligible = new Set(groups.map((group) => group.id));
  const fees = (await ctx.records("fees")).filter((fee) =>
    eligible.has(String(fee.class)),
  );
  return {
    sections: [
      studentDetails(student, { full: key !== "enrollment-confirmation" }),
      ...(ctx.selectedClass && groups.length
        ? [
            classDetails(ctx.selectedClass, refs, {
              contact: role !== "teacher",
              enrollment: "Enrolled",
            }),
          ]
        : []),
      classTable(groups, refs, "Enrolled classes", { enrollment: true }),
      ...(fees.length ? [feeTable(fees, refs)] : []),
    ],
  };
}

export async function classDocument(key, ctx) {
  const refs = await ctx.references();
  if (key === "class-timetable" || key === "class-summary") {
    const days = [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ];
    const classes = (await ctx.groups()).sort(
      (a, b) =>
        days.indexOf(a.day) - days.indexOf(b.day) ||
        (a.startTime || "").localeCompare(b.startTime || "") ||
        a.code.localeCompare(b.code),
    );
    return {
      metrics: [
        ["Classes", classes.length],
        ["Active", classes.filter((group) => group.status === "Active").length],
      ],
      sections: [classTable(classes, refs, "Class schedules")],
    };
  }
  const group = ctx.selectedClass;
  return {
    sections: [
      classDetails(group, refs, {
        contact: true,
        registration: key === "class-registration",
        capacity: ctx.actor.role !== "student",
        enrollment:
          ctx.actor.role === "student"
            ? "Enrolled"
            : `${group.students.length} student(s)`,
      }),
      ...(ctx.actor.role === "student"
        ? []
        : [roster(group, refs, ctx.actor.role === "admin")]),
      ...(key !== "class-information" || ctx.actor.role === "teacher"
        ? []
        : [feeTable(await ctx.records("fees"), refs)]),
    ],
  };
}
