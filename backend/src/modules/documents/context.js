import { queryResource, readResource } from "../queries.js";
import { instituteToday } from "../../utils/dates.js";
import { fail } from "../../utils/errors.js";

const lkr = new Intl.NumberFormat("en-LK", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const money = (minor) => `LKR ${lkr.format(minor / 100)}`;
export const total = (rows, key) =>
  rows.reduce((sum, row) => sum + row[key], 0);
export const recordDate = (value) =>
  value ? instituteToday(new Date(value)) : "";
export const person = (row) => row?.profile?.name || "";
export const balance = (fee) => fee.amountMinor - fee.paidMinor;
export const outstanding = (fees) =>
  total(fees, "amountMinor") - total(fees, "paidMinor");
export const paymentStatus = (fee) =>
  balance(fee) === 0 ? "Paid" : fee.paidMinor ? "Partially paid" : "Unpaid";
export const details = (title, rows) => ({
  title,
  pairs: rows.filter(
    ([, value]) => value !== undefined && value !== null && value !== "",
  ),
});
export const table = (title, columns, rows) => ({ title, columns, rows });
export const groupBy = (rows, key) => Map.groupBy(rows, key);
export const inPeriod = (value, { from, to }) =>
  (!from && !to) ||
  (!!value && (!from || value >= from) && (!to || value <= to));

async function all(resource, actor, query = {}) {
  const limit = 500;
  const data = [];
  for (let page = 1; ; page++) {
    const result = await queryResource(resource, actor, {
      ...query,
      page,
      limit,
    });
    if (result.meta.total > 24_000) reportTooLarge();
    data.push(...result.data);
    if (page >= result.meta.pages) return data;
  }
}

export function reportTooLarge() {
  fail(
    422,
    "DOCUMENT_TOO_LARGE",
    "Choose a shorter date range or filter by class or student.",
  );
}

export function schedule(group) {
  if (!group?.day || !group.startTime || !group.endTime) return "";
  const minutes = (time) => {
    const [hours, mins] = time.split(":").map(Number);
    return hours * 60 + mins;
  };
  const duration = minutes(group.endTime) - minutes(group.startTime);
  const times = `${group.day} ${group.startTime}-${group.endTime}`;
  return duration > 0 ? `${times} (${duration} min)` : times;
}

export async function documentContext(actor, filters) {
  const read = (resource, value) => readResource(resource, actor, value);
  const [student, selectedClass] = await Promise.all([
    filters.student ? read("students", filters.student) : null,
    filters.class ? read("classes", filters.class) : null,
  ]);
  let lookups;
  const references = () =>
    (lookups ??= Promise.all(
      ["students", "teachers", "subjects", "classes"].map(async (resource) => [
        resource,
        new Map(
          (await all(resource, actor)).map((record) => [record.id, record]),
        ),
      ]),
    ).then(Object.fromEntries));
  async function groups({ enrolled = false } = {}) {
    const refs = await references();
    return [...refs.classes.values()].filter(
      (group) =>
        (!selectedClass || group.id === selectedClass.id) &&
        (!filters.teacher || String(group.teacher) === filters.teacher) &&
        (!filters.subject || String(group.subject) === filters.subject) &&
        (!(enrolled && student) ||
          actor.role === "student" ||
          group.students?.some((id) => String(id) === student.id)),
    );
  }
  async function records(resource) {
    const query = Object.fromEntries(
      Object.entries({
        class: filters.class,
        student: filters.student,
        from: filters.from,
        to: filters.to,
      }).filter(([, value]) => value !== undefined),
    );
    const data = await all(resource, actor, query);
    if (!filters.teacher && !filters.subject) return data;
    const allowed = new Set((await groups()).map((group) => group.id));
    return data.filter((row) => allowed.has(String(row.class)));
  }
  return {
    actor,
    filters,
    student,
    selectedClass,
    read,
    references,
    groups,
    records,
  };
}

export function className(group) {
  return group ? `${group.name} (${group.code})` : "Class unavailable";
}

export function classDetails(group, refs, options = {}) {
  const tutor = refs.teachers.get(String(group.teacher));
  return details("Tuition class", [
    ["Class", className(group)],
    ["Subject", refs.subjects.get(String(group.subject))?.name],
    ["Grade", group.grade],
    ["Assigned teacher", person(tutor)],
    [
      "Teacher contact",
      (options.contact &&
        [tutor?.profile?.phone, tutor?.profile?.email]
          .filter(Boolean)
          .join("  |  ")) ||
        "",
    ],
    ["Schedule", schedule(group)],
    ["Location", group.room],
    ["Class status", group.status],
    ["Enrollment", options.enrollment],
    ["Capacity", options.capacity ? group.capacity : undefined],
    ["Registered", options.registration ? recordDate(group.createdAt) : ""],
  ]);
}

export function classTable(
  groups,
  refs,
  title = "Tuition classes",
  { enrollment = false, counts = false } = {},
) {
  return table(
    title,
    [
      ["Class / subject", "*"],
      ["Teacher", 88],
      ["Schedule", 103],
      ["Location", 54],
      [enrollment ? "Enrollment" : "Status", 55],
      ...(counts ? [["Enrolled", 54]] : []),
    ],
    groups.map((group) => [
      [
        className(group),
        [
          refs.subjects.get(String(group.subject))?.name,
          group.grade && `Grade ${group.grade}`,
        ]
          .filter(Boolean)
          .join(" | "),
      ]
        .filter(Boolean)
        .join("\n"),
      person(refs.teachers.get(String(group.teacher))),
      schedule(group),
      group.room,
      enrollment ? `Enrolled\n${group.status}` : group.status,
      ...(counts ? [group.students.length] : []),
    ]),
  );
}

export function studentDetails(student, { full = false } = {}) {
  const p = student.profile;
  return details("Student information", [
    ["Student", p.name],
    ["Registration ID", student.username],
    ["Grade", p.grade],
    ["Medium", p.medium],
    ["Account status", student.status],
    ["Registered", recordDate(student.createdAt)],
    ...(full
      ? [
          ["Date of birth", p.dob],
          ["School", p.school],
          ["Email", p.email],
          ["Phone", p.phone],
          ["Address", p.address],
          ["Parent / guardian", p.guardian],
          ["Relationship", p.relationship],
          ["Guardian phone", p.guardianPhone],
        ]
      : []),
  ]);
}

export function teacherDetails(teacher) {
  const p = teacher.profile;
  return details("Teacher information", [
    ["Teacher", p.name],
    ["Registration ID", teacher.username],
    ["Account status", teacher.status],
    ["Registered", recordDate(teacher.createdAt)],
    ["Specialisation", p.specialisation],
    ["Qualification", p.qualification],
    ["Experience (years)", p.experience],
    ["Email", p.email],
    ["Phone", p.phone],
    ["Address", p.address],
  ]);
}

export function feeTable(fees, refs, { wide = false } = {}) {
  const section = table(
    "Fee obligations",
    [
      ...(wide
        ? [
            ["Student", 117],
            ["Class code", 96],
            ["Fee description", "*"],
          ]
        : [["Student / class / fee", "*"]]),
      ["Due date", 59],
      ["Total fee", 72],
      ["Paid", 70],
      ["Balance", 70],
      ["Status", 60],
    ],
    fees.map((fee) => {
      const account = refs.students.get(String(fee.student));
      const student = [person(account), account?.username]
        .filter(Boolean)
        .join("\n");
      const group = refs.classes.get(String(fee.class));
      return [
        ...(wide
          ? [student, group?.code, fee.description]
          : [
              [student, className(group), fee.description]
                .filter(Boolean)
                .join("\n"),
            ]),
        fee.dueDate,
        money(fee.amountMinor),
        money(fee.paidMinor),
        money(balance(fee)),
        paymentStatus(fee),
      ];
    }),
  );
  if (fees.length)
    section.total = [
      "Total",
      ...(wide ? ["", ""] : []),
      "",
      money(total(fees, "amountMinor")),
      money(total(fees, "paidMinor")),
      money(outstanding(fees)),
      "",
    ];
  return section;
}
