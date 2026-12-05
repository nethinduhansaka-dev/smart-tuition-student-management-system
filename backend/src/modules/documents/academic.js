import {
  classDetails,
  className,
  classTable,
  details,
  groupBy,
  inPeriod,
  money,
  person,
  recordDate,
  reportTooLarge,
  studentDetails,
  table,
  total,
} from "./context.js";

function attendanceEntries(attendance, status) {
  const entries = [];
  for (const session of attendance) {
    for (const entry of session.entries) {
      if (status && entry.status !== status) continue;
      entries.push({
        student: String(entry.student),
        class: String(session.class),
        date: session.date,
        status: entry.status,
      });
      if (entries.length > 24_000) reportTooLarge();
    }
  }
  return entries;
}

const states = ["Present", "Absent", "Late"];
const countStates = (entries) =>
  states.map(
    (status) => entries.filter((entry) => entry.status === status).length,
  );
const weekStart = (iso) => {
  const day = new Date(iso);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
};

async function supportingDetails(ctx, refs, classIds) {
  return [
    ...(ctx.selectedClass ? [classDetails(ctx.selectedClass, refs)] : []),
    ...(!ctx.selectedClass && !ctx.student && classIds.size
      ? [
          classTable(
            (await ctx.groups()).filter((group) => classIds.has(group.id)),
            refs,
          ),
        ]
      : []),
  ];
}

export async function attendanceDocument(key, ctx) {
  const [refs, sessions] = await Promise.all([
    ctx.references(),
    ctx.records("attendance"),
  ]);
  const entries = attendanceEntries(sessions, ctx.filters.attendanceStatus);
  const summaries = {
    "weekly-attendance": [
      "Week starting",
      (entry) => weekStart(entry.date),
      (id) => id,
    ],
    "monthly-attendance": [
      "Month",
      (entry) => entry.date.slice(0, 7),
      (id) => id,
    ],
    "student-attendance-summary": [
      "Student",
      (entry) => entry.student,
      (id) => person(refs.students.get(id)) || "Student unavailable",
    ],
    "class-attendance-summary": [
      "Tuition class",
      (entry) => entry.class,
      (id) => className(refs.classes.get(id)),
    ],
  };
  const summary = summaries[key];
  const section = summary
    ? table(
        "Recorded attendance",
        [
          [summary[0], "*"],
          ...states.map((status) => [status, 69]),
          ["Total", 65],
        ],
        [...groupBy(entries, summary[1])]
          .map(([id, group]) => [
            summary[2](id),
            ...countStates(group),
            group.length,
          ])
          .sort(([a], [b]) => a.localeCompare(b)),
      )
    : table(
        "Recorded attendance",
        [
          ["Session date", 75],
          ["Tuition class", "*"],
          ["Student / registration ID", "*"],
          ["Status", 80],
        ],
        entries.map((entry) => {
          const student = refs.students.get(entry.student);
          return [
            entry.date,
            className(refs.classes.get(entry.class)),
            [person(student), student?.username].filter(Boolean).join("\n") ||
              "Student unavailable",
            entry.status,
          ];
        }),
      );
  return {
    metrics: [
      ["Entries", entries.length],
      ...states.map((status, i) => [status, countStates(entries)[i]]),
    ],
    sections: [
      ...(ctx.student ? [studentDetails(ctx.student)] : []),
      ...(ctx.selectedClass
        ? await supportingDetails(ctx, refs, new Set())
        : []),
      section,
      ...(!ctx.selectedClass && ctx.student
        ? [
            classTable(
              await ctx.groups({ enrolled: true }),
              refs,
              "Enrolled classes",
              { enrollment: true },
            ),
          ]
        : []),
      ...(!ctx.selectedClass && !ctx.student
        ? await supportingDetails(
            ctx,
            refs,
            new Set(entries.map((entry) => entry.class)),
          )
        : []),
    ],
  };
}

function examEntries(exams) {
  const entries = [];
  for (const exam of exams) {
    for (const result of exam.results) {
      entries.push({
        exam,
        student: String(result.student),
        mark: result.mark,
      });
      if (entries.length > 24_000) reportTooLarge();
    }
  }
  return entries;
}

export async function examinationDocument(ctx) {
  const [refs, exams] = await Promise.all([
    ctx.references(),
    ctx.records("examinations"),
  ]);
  const results = examEntries(exams);
  return {
    metrics: [
      ["Assessments", exams.length],
      ["Recorded results", results.length],
    ],
    sections: [
      ...(ctx.student ? [studentDetails(ctx.student)] : []),
      ...(ctx.selectedClass ? [classDetails(ctx.selectedClass, refs)] : []),
      table(
        "Assessment results",
        [
          ["Date", 64],
          ["Assessment / class", "*"],
          ["Student", 90],
          ["Mark", 54],
          ["Maximum", 62],
          ["Publication", 66],
        ],
        results.map(({ exam, student, mark }) => [
          exam.date,
          `${exam.name}\n${className(refs.classes.get(String(exam.class)))}`,
          person(refs.students.get(student)) || "Student unavailable",
          mark,
          exam.maxMarks,
          exam.published ? "Published" : "Draft",
        ]),
      ),
      ...(!ctx.selectedClass && ctx.student
        ? [
            classTable(
              await ctx.groups({ enrolled: true }),
              refs,
              "Enrolled classes",
              { enrollment: true },
            ),
          ]
        : []),
      ...(!ctx.selectedClass && !ctx.student
        ? await supportingDetails(
            ctx,
            refs,
            new Set(exams.map((exam) => String(exam.class))),
          )
        : []),
    ],
  };
}

export async function operationsDocument(key, ctx) {
  const [refs, groups, sessions, exams, payments] = await Promise.all([
    ctx.references(),
    ctx.groups(),
    ctx.records("attendance"),
    ctx.records("examinations"),
    ctx.records("payments"),
  ]);
  const attendance = attendanceEntries(sessions);
  const published = examEntries(exams.filter((exam) => exam.published));
  const registered = new Set(
    groups.flatMap((group) => group.students.map(String)),
  );
  const restricted =
    ctx.filters.class || ctx.filters.teacher || ctx.filters.subject;
  const students = [...refs.students.values()].filter(
    (student) =>
      (!restricted || registered.has(student.id)) &&
      inPeriod(recordDate(student.createdAt), ctx.filters),
  );
  const sessionsByClass = groupBy(sessions, (session) => String(session.class));
  const attendanceByClass = groupBy(attendance, (entry) => entry.class);
  const resultsByClass = groupBy(published, ({ exam }) => String(exam.class));
  const paymentsByClass = groupBy(payments, (payment) => String(payment.class));
  const percentage = (results) =>
    results.length
      ? `${(results.reduce((sum, result) => sum + (result.mark / result.exam.maxMarks) * 100, 0) / results.length).toFixed(1)}%`
      : "";
  const performance = key === "institute-performance";
  return {
    metrics: [
      ["Current classes", groups.length],
      ["Attendance entries", attendance.length],
      ["Collections in period", money(total(payments, "amountMinor"))],
    ],
    sections: [
      details("Report measures", [
        ["New registrations in period", students.length],
        ["Recorded sessions", sessions.length],
        ["Published results in period", published.length],
        ...(performance
          ? [["Mean published result percentage", percentage(published)]]
          : []),
        [
          "Roster and timetable",
          "Current assignment and enrollment at generation time.",
        ],
      ]),
      table(
        performance ? "Class performance" : "Class activity",
        [
          ["Tuition class", "*"],
          ["Roster", 48],
          ["Sessions", 48],
          ["Present", 48],
          ["Absent", 46],
          ["Late", 44],
          [performance ? "Mean result" : "Collected", 92],
        ],
        groups.map((group) => [
          className(group),
          group.students.length,
          sessionsByClass.get(group.id)?.length || 0,
          ...countStates(attendanceByClass.get(group.id) || []),
          performance
            ? percentage(resultsByClass.get(group.id) || [])
            : money(total(paymentsByClass.get(group.id) || [], "amountMinor")),
        ]),
      ),
      classTable(groups, refs),
    ],
  };
}
