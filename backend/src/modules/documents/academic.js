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
export function attendanceFigures(entries) {
  const counts = { Present: 0, Absent: 0, Late: 0 };
  for (const { status } of entries) counts[status]++;
  const attended = counts.Present + counts.Late;
  const ratio = entries.length ? attended / entries.length : null;
  return {
    counts: states.map((status) => counts[status]),
    ratio,
    rate: ratio === null ? null : `${Math.round(100 * ratio)}%`,
  };
}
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
  const recorded = ctx.filters.attendanceStatus
    ? attendanceEntries(sessions)
    : entries;
  const attendance = attendanceFigures(recorded);
  const selected =
    recorded === entries ? attendance : attendanceFigures(entries);
  const rateLabel = ctx.filters.attendanceStatus
    ? "Overall attendance"
    : "Attendance";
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
          ["Recorded", 56],
          ...(!ctx.filters.attendanceStatus ? [["Attendance", 75]] : []),
        ],
        [...groupBy(entries, summary[1])]
          .map(([id, group]) => [
            summary[2](id),
            ...attendanceFigures(group).counts,
            group.length,
            ...(!ctx.filters.attendanceStatus
              ? [attendanceFigures(group).rate]
              : []),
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
  const months = [...groupBy(recorded, (entry) => entry.date.slice(0, 7))].sort(
    ([a], [b]) => a.localeCompare(b),
  );
  const blank =
    key === "class-attendance" &&
    !recorded.length &&
    !ctx.filters.attendanceStatus &&
    ctx.selectedClass.students.length;
  const monthlyBreakdown =
    key === "student-attendance"
      ? table(
          "Monthly attendance",
          [
            ["Month", "*"],
            ...states.map((state) => [state, 58]),
            ["Recorded", 65],
            ["Attendance", 75],
          ],
          months.map(([month, rows]) => {
            const { counts, rate } = attendanceFigures(rows);
            return [month, ...counts, rows.length, rate];
          }),
        )
      : null;
  return {
    metrics: [
      [
        ctx.filters.attendanceStatus ? "Matching entries" : "Recorded entries",
        entries.length,
      ],
      ...states.map((status, i) => [status, selected.counts[i]]),
      [rateLabel, attendance.rate],
    ],
    highlight: rateLabel,
    sections: [
      ...(ctx.student
        ? [studentDetails(ctx.student)]
        : ctx.actor.role === "student" && refs.students.get(ctx.actor.id)
          ? [studentDetails(refs.students.get(ctx.actor.id))]
          : []),
      ...(ctx.selectedClass
        ? await supportingDetails(ctx, refs, new Set())
        : []),
      details("Attendance basis", [
        [
          "Calculation",
          "Present and Late entries divided by all recorded attendance entries. Unrecorded sessions are excluded.",
        ],
        ...(ctx.filters.attendanceStatus
          ? [
              [
                "Status filter",
                "The counts and recorded-entry table apply the selected status. The overall rate and monthly figures include all statuses.",
              ],
            ]
          : []),
      ]),
      ...(monthlyBreakdown ? [monthlyBreakdown] : []),
      ...(months.length &&
      key !== "daily-attendance" &&
      key !== "class-attendance"
        ? [
            {
              title:
                months.length > 6
                  ? "Attendance by month | latest 6 recorded months"
                  : "Attendance by month",
              bars: months.slice(-6).map(([month, rows]) => {
                const { ratio, rate } = attendanceFigures(rows);
                return [month, ratio, rate];
              }),
            },
          ]
        : []),
      section,
      ...(blank
        ? [
            {
              ...table(
                "Blank marking sheet | current class roster",
                [
                  ["Student", "*"],
                  ["Attendance mark", 155],
                ],
                ctx.selectedClass.students
                  .map((id) => refs.students.get(String(id)))
                  .filter(Boolean)
                  .map((student) => [person(student), ""]),
              ),
              blankValues: true,
            },
          ]
        : []),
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

const markRatio = ({ exam, mark }) => mark / exam.maxMarks;
const meanRatio = (rows) =>
  rows.reduce((sum, row) => sum + markRatio(row), 0) / rows.length;
const markPercent = (ratio) => `${(100 * ratio).toFixed(1)}%`;

export async function examinationDocument(ctx) {
  const [refs, exams] = await Promise.all([
    ctx.references(),
    ctx.records("examinations"),
  ]);
  const results = examEntries(exams);
  const subjects = [
    ...groupBy(results, ({ exam }) =>
      String(refs.classes.get(String(exam.class))?.subject),
    ),
  ]
    .map(([id, records]) => [
      refs.subjects.get(id)?.name || "Subject unavailable",
      meanRatio(records),
    ])
    .sort(([a], [b]) => a.localeCompare(b));
  const extremes = results.reduce(
    ([low, high], result) => {
      const ratio = markRatio(result);
      return [Math.min(low, ratio), Math.max(high, ratio)];
    },
    [Infinity, -Infinity],
  );
  const individual = Boolean(ctx.student) || ctx.actor.role === "student";
  const owner = ctx.student || (individual && refs.students.get(ctx.actor.id));
  return {
    metrics: [
      ["Assessments", exams.length],
      ["Recorded results", results.length],
      ["Mean score", results.length ? markPercent(meanRatio(results)) : null],
      ...(!individual && results.length
        ? [
            ["Highest score", markPercent(extremes[1])],
            ["Lowest score", markPercent(extremes[0])],
          ]
        : []),
    ],
    highlight: "Mean score",
    sections: [
      ...(owner ? [studentDetails(owner)] : []),
      ...(ctx.selectedClass ? [classDetails(ctx.selectedClass, refs)] : []),
      ...(subjects.length
        ? [
            {
              title:
                subjects.length > 8
                  ? "Mean score by subject | first 8 subjects"
                  : "Mean score by subject",
              bars: subjects
                .slice(0, 8)
                .map(([label, ratio]) => [label, ratio, markPercent(ratio)]),
            },
          ]
        : []),
      table(
        "Assessment results",
        [
          ["Date", 64],
          ["Assessment / class", "*"],
          ...(!individual ? [["Student / registration ID", "*"]] : []),
          ["Mark", 38],
          ["Maximum", 55],
          ["Score", 46],
          ["Publication", 57],
        ],
        results.map(({ exam, student, mark }) => {
          const account = refs.students.get(student);
          const group = refs.classes.get(String(exam.class));
          return [
            exam.date,
            [
              exam.name,
              className(group),
              refs.subjects.get(String(group?.subject))?.name,
            ]
              .filter(Boolean)
              .join("\n"),
            ...(!individual
              ? [
                  [person(account), account?.username]
                    .filter(Boolean)
                    .join("\n") || "Student unavailable",
                ]
              : []),
            mark,
            exam.maxMarks,
            markPercent(markRatio({ exam, mark })),
            exam.published ? "Published" : "Draft",
          ];
        }),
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

export async function classActivity(ctx, classes) {
  const [sessions, exams] = await Promise.all([
    ctx.records("attendance"),
    ctx.records("examinations"),
  ]);
  const attendance = groupBy(
    attendanceEntries(sessions),
    (entry) => entry.class,
  );
  const marks = groupBy(
    examEntries(exams.filter((exam) => exam.published)),
    ({ exam }) => String(exam.class),
  );
  return table(
    "Class attendance and published performance",
    [
      ["Tuition class", "*"],
      ["Enrolled", 52],
      ["Recorded", 59],
      ["Attendance", 70],
      ["Published results", 67],
      ["Mean score", 68],
    ],
    classes.map((group) => {
      const entries = attendance.get(group.id) || [];
      const results = marks.get(group.id) || [];
      return [
        className(group),
        group.students.length,
        entries.length,
        attendanceFigures(entries).rate,
        results.length,
        results.length ? markPercent(meanRatio(results)) : null,
      ];
    }),
  );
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
    results.length ? markPercent(meanRatio(results)) : "";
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
          ...attendanceFigures(attendanceByClass.get(group.id) || []).counts,
          performance
            ? percentage(resultsByClass.get(group.id) || [])
            : money(total(paymentsByClass.get(group.id) || [], "amountMinor")),
        ]),
      ),
      classTable(groups, refs),
    ],
  };
}
