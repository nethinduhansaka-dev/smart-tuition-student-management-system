import sharp from "sharp";
import { readFile } from "node:fs/promises";
import {
  createImageStorage,
  imageKeyPattern,
} from "../profile-image/storage.js";
import { defaultAvatarName, neutralAvatar } from "../profile-image/defaults.js";
import { studentCardIdentity } from "../people/student-record.js";
import { fail } from "../../utils/errors.js";
import { attendanceFigures, classActivity } from "./academic.js";
import {
  classDetails,
  classTable,
  details,
  feeTable,
  inPeriod,
  money,
  outstanding,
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
      ["Contact", 172],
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
      ["Account status", 85],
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

const avatarDirectory = new URL(
  "../../../../frontend/public/images/avatars/",
  import.meta.url,
);
const cardPortrait = (bytes) =>
  sharp(bytes)
    .resize(412, 492, { fit: "cover" })
    .composite([
      {
        input: Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" width="412" height="492"><rect width="412" height="492" rx="38" fill="white"/></svg>',
        ),
        blend: "dest-in",
      },
    ])
    .png()
    .toBuffer();

const cachedDefaults = new Map();
const reportPortrait = (bytes) =>
  sharp(bytes, { limitInputPixels: 16_000_000 })
    .resize(200, 232, { fit: "cover" })
    .png()
    .toBuffer();

async function profilePortrait(account, config, transform = reportPortrait) {
  const photoKey = account.profileImageUrl?.split("/").at(-1);
  let photo;
  if (imageKeyPattern.test(photoKey || "")) {
    const storage =
      config.imageStorage || createImageStorage(config.profileImageDirectory);
    photo = await storage
      .read(photoKey)
      .then(transform)
      .catch(() => null);
  }
  if (!photo) {
    const fallback =
      account.defaultAvatar ||
      defaultAvatarName(account.role, account.profile?.gender);
    for (const candidate of new Set([fallback, neutralAvatar])) {
      const key = `${transform.name}/${candidate}`;
      if (!cachedDefaults.has(key))
        cachedDefaults.set(
          key,
          readFile(new URL(candidate, avatarDirectory))
            .then(transform)
            .catch(() => {
              cachedDefaults.delete(key);
              return null;
            }),
        );
      photo = await cachedDefaults.get(key);
      if (photo) break;
    }
  }
  return photo ? `data:image/png;base64,${photo.toString("base64")}` : null;
}

export async function accountDocument(key, ctx, config) {
  const student = ctx.student;
  if (key === "student-id-card") {
    const identity = studentCardIdentity(student, config.origin);
    return {
      identity: {
        ...identity,
        photo: await profilePortrait(
          { ...student, defaultAvatar: identity.defaultAvatar },
          config,
          cardPortrait,
        ),
      },
    };
  }
  const refs = await ctx.references();
  const subject = ctx.filters.subject;
  const role = ctx.actor.role;
  if (key === "student-directory") {
    const restrict = ctx.filters.class || ctx.filters.teacher || subject;
    const enrolled = restrict
      ? new Set(
          (await ctx.groups()).flatMap((group) => group.students.map(String)),
        )
      : null;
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
            ["Contact", 172],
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
    const groups = await ctx.groups();
    const assignments = key === "teacher-assignments";
    return {
      filenameId: teacher.username,
      ...(assignments
        ? {
            metrics: [
              ["Assigned classes", groups.length],
              [
                "Class enrollments",
                groups.reduce((sum, group) => sum + group.students.length, 0),
              ],
            ],
          }
        : {}),
      sections: [
        {
          ...teacherDetails(teacher),
          photo: assignments ? null : await profilePortrait(teacher, config),
        },
        classTable(groups, refs, "Assigned classes", { counts: assignments }),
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
  const confirmation = key === "enrollment-confirmation";
  const [fees, portrait, sessions] = await Promise.all([
    ctx
      .records("fees")
      .then((records) =>
        records.filter((fee) => eligible.has(String(fee.class))),
      ),
    confirmation ? null : profilePortrait(student, config),
    key === "student-profile" ? ctx.records("attendance") : null,
  ]);
  const attendance = sessions
    ? attendanceFigures(sessions.flatMap((session) => session.entries))
    : null;
  return {
    filenameId: student.username,
    ...(confirmation
      ? {
          notice: `Current enrollment records confirm that ${person(student)} is enrolled in the classes listed below.`,
        }
      : {}),
    ...(attendance
      ? {
          metrics: [
            ["Current classes", groups.length],
            ["Recorded attendance", attendance.rate],
            ["Outstanding on listed fees", money(outstanding(fees))],
          ],
        }
      : {}),
    sections: [
      { ...studentDetails(student, { full: !confirmation }), photo: portrait },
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
      sections: [
        ...(key === "class-summary" ? [await classActivity(ctx, classes)] : []),
        classTable(classes, refs, "Class schedules"),
      ],
    };
  }
  const group = ctx.selectedClass;
  return {
    filenameId: group.code,
    ...(ctx.actor.role === "student"
      ? {}
      : {
          metrics: [["Currently enrolled", group.students.length]],
        }),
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
