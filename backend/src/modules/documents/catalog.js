import { z } from "zod";
import { date, id } from "../../validators/index.js";
import { fail } from "../../utils/errors.js";

const admin = ["admin"];
const student = ["admin", "student"];
const teacher = ["admin", "teacher"];
const all = ["admin", "teacher", "student"];
const dates = ["from", "to"];
const classes = ["class", "teacher", "subject"];
const ledger = [...dates, ...classes, "student", "paymentStatus"];
const attendance = [...dates, ...classes, "student", "attendanceStatus"];
const list = [
  [
    "student-registration",
    "Student Registration Details",
    "Students",
    admin,
    "student",
  ],
  ["student-profile", "Student Profile", "Students", student, "student"],
  ["student-id-card", "Student ID Card", "Students", student, "student"],
  [
    "enrollment-confirmation",
    "Student Enrollment Confirmation",
    "Students",
    student,
    "student",
    ["class"],
  ],
  [
    "student-academic",
    "Student Academic Report",
    "Students",
    student,
    "student",
    [...dates, "class"],
  ],
  [
    "student-attendance",
    "Student Attendance Report",
    "Students",
    all,
    "student",
    [...dates, "class", "attendanceStatus"],
  ],
  [
    "student-payments",
    "Student Payment History",
    "Students",
    student,
    "student",
    [...dates, "class"],
  ],
  [
    "teacher-registration",
    "Teacher Registration Details",
    "Teachers",
    admin,
    "teacher",
  ],
  ["teacher-profile", "Teacher Profile", "Teachers", teacher, "teacher"],
  [
    "teacher-assignments",
    "Teacher Class Assignments",
    "Teachers",
    teacher,
    "teacher",
    ["subject"],
  ],
  ["class-information", "Class Information Sheet", "Classes", all, "class"],
  [
    "class-registration",
    "Class Registration Report",
    "Classes",
    teacher,
    "class",
  ],
  ["class-roster", "Class Student List", "Classes", teacher, "class"],
  ["class-timetable", "Class Timetable", "Classes", all, null, classes],
  [
    "class-attendance",
    "Class Attendance Sheet",
    "Classes",
    teacher,
    "class",
    [...dates, "attendanceStatus"],
  ],
  [
    "class-fees",
    "Class Fee Obligations",
    "Classes",
    student,
    "class",
    ledger.filter((field) => field !== "class"),
  ],
  ["payment-receipt", "Payment Receipt", "Finance", student, "payment"],
  ["fee-invoice", "Student Fee Invoice", "Finance", student, "fee"],
  [
    "outstanding-payments",
    "Outstanding Payment Report",
    "Finance",
    student,
    null,
    ledger,
  ],
  [
    "monthly-income",
    "Monthly Income Report",
    "Finance",
    admin,
    null,
    [...dates, ...classes],
  ],
  [
    "daily-collections",
    "Daily Collection Report",
    "Finance",
    admin,
    null,
    [...dates, ...classes],
  ],
  [
    "payment-history",
    "Payment History Report",
    "Finance",
    student,
    null,
    [...dates, ...classes, "student"],
  ],
  ["financial-summary", "Financial Summary", "Finance", admin, null, ledger],
  [
    "daily-attendance",
    "Daily Attendance Report",
    "Attendance",
    all,
    null,
    attendance,
  ],
  [
    "weekly-attendance",
    "Weekly Attendance Report",
    "Attendance",
    all,
    null,
    attendance,
  ],
  [
    "monthly-attendance",
    "Monthly Attendance Report",
    "Attendance",
    all,
    null,
    attendance,
  ],
  [
    "student-attendance-summary",
    "Student Attendance Summary",
    "Attendance",
    all,
    null,
    attendance,
  ],
  [
    "class-attendance-summary",
    "Class Attendance Summary",
    "Attendance",
    teacher,
    null,
    attendance,
  ],
  [
    "student-directory",
    "Student Directory",
    "Administration",
    admin,
    null,
    [...dates, ...classes, "student"],
  ],
  [
    "teacher-directory",
    "Teacher Directory",
    "Administration",
    admin,
    null,
    ["teacher", "subject"],
  ],
  ["class-summary", "Class Summary", "Administration", teacher, null, classes],
  [
    "examination-results",
    "Examination Results Report",
    "Administration",
    all,
    null,
    [...dates, ...classes, "student"],
  ],
  [
    "monthly-operations",
    "Monthly Operational Report",
    "Administration",
    admin,
    "month",
    classes,
  ],
  [
    "institute-performance",
    "Institute Performance Report",
    "Administration",
    admin,
    null,
    [...dates, ...classes],
  ],
];
const catalog = new Map(
  list.map(([key, title, group, roles, target, filters = []]) => [
    key,
    { key, title, group, roles, target, filters },
  ]),
);

export function documentCatalog(role) {
  return [...catalog.values()]
    .filter((item) => item.roles.includes(role))
    .map(({ key, title, group, target, filters }) => ({
      key,
      title,
      group,
      target,
      filters,
    }));
}

export function documentRequest(key, role, query) {
  const definition = catalog.get(key);
  if (!definition) fail(404, "NOT_FOUND", "Document type was not found.");
  if (!definition.roles.includes(role))
    fail(403, "FORBIDDEN", "You do not have access to this document.");
  const fields = {
    from: date,
    to: date,
    student: id,
    teacher: id,
    class: id,
    subject: id,
    fee: id,
    payment: id,
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    attendanceStatus: z.enum(["Present", "Absent", "Late"]),
    paymentStatus: z.enum(["Paid", "Partially paid", "Unpaid"]),
  };
  const shape = Object.fromEntries(
    definition.filters.map((name) => [name, fields[name].optional()]),
  );
  if (definition.target) shape[definition.target] = fields[definition.target];
  const filters = z
    .strictObject(shape)
    .refine(({ from, to }) => !from || !to || from <= to, {
      path: ["to"],
      message: "End date must be on or after the start date.",
    })
    .parse(query);
  if (filters.month) {
    const [year, month] = filters.month.split("-").map(Number);
    const last = new Date(`${filters.month}-01T00:00:00Z`);
    last.setUTCFullYear(year, month, 0);
    filters.from = `${filters.month}-01`;
    filters.to = last.toISOString().slice(0, 10);
  }
  return { definition, filters };
}
