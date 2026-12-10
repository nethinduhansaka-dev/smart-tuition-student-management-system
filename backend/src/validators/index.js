import { z } from "zod";
import { instituteToday } from "../utils/dates.js";
export const id = z.string().regex(/^[a-f\d]{24}$/i, "Invalid record ID");
const text = z.string().trim().min(1).max(150);
const optional = z.string().trim().max(500).optional();
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s);
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s;
  }, "Invalid calendar date");
const pastDate = date.refine(
  (s) => s <= instituteToday(),
  "Date cannot be in the future",
);
export const password = z.string().min(12).max(128);
export const profile = z.strictObject({
  name: text,
  email: z.email().max(254),
  phone: z.string().regex(/^[+\d ()-]{7,20}$/),
  address: optional,
  dob: pastDate.optional(),
  gender: optional,
  school: optional,
  grade: optional,
  medium: optional,
  guardian: optional,
  guardianPhone: optional,
  relationship: optional,
  nic: optional,
  nationality: optional,
  qualification: optional,
  experience: z.number().int().min(0).max(100).optional(),
  specialisation: optional,
});
const accountCredentials = z.strictObject({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,80}$/),
  password,
});
const staffProfile = profile.extend({
  gender: z.string().trim().min(1, "Select a gender.").max(500),
});
export const createUser = z.discriminatedUnion("role", [
  accountCredentials.extend({
    role: z.literal("admin"),
    profile: staffProfile,
  }),
  accountCredentials.extend({
    role: z.literal("teacher"),
    profile: staffProfile,
  }),
  accountCredentials.extend({ role: z.literal("student"), profile }),
]);
export const updateUser = z
  .strictObject({
    profile: profile.optional(),
    status: z.enum(["Active", "Inactive"]).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "No changes supplied");
export const login = z.strictObject({
  username: z.string().trim().toLowerCase().min(1).max(80),
  password: z.string().min(1).max(128),
});
export const changePassword = z.strictObject({
  currentPassword: z.string().min(1).max(128),
  password,
});
export const subject = z.strictObject({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{1,30}$/),
  name: text,
});
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a valid 24-hour time");
export const classBody = z
  .strictObject({
    code: z.string().regex(/^[A-Za-z0-9-]{1,60}$/),
    name: text,
    subject: id,
    teacher: id,
    capacity: z.number().int().min(1).max(1000),
    grade: optional,
    room: text,
    day: z.enum([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ]),
    startTime: time,
    endTime: time,
    status: z.enum(["Active", "Inactive"]).default("Active"),
    students: z.array(id).max(1000).default([]),
  })
  .refine((v) => v.startTime < v.endTime, "End time must follow start time")
  .refine(
    (v) => new Set(v.students).size === v.students.length,
    "Duplicate students",
  )
  .refine((v) => v.students.length <= v.capacity, "Capacity exceeded");
export const attendance = z
  .strictObject({
    class: id,
    date: pastDate,
    revision: z.number().int().min(0).optional(),
    entries: z
      .array(
        z.strictObject({
          student: id,
          status: z.enum(["Present", "Absent", "Late"]),
        }),
      )
      .min(1)
      .max(1000),
  })
  .refine(
    (v) => new Set(v.entries.map((e) => e.student)).size === v.entries.length,
    "Duplicate students",
  );
export const fee = z.strictObject({
  student: id,
  class: id,
  description: text,
  amountMinor: z.number().int().positive().max(1000000000),
  dueDate: date.optional(),
});
export const payment = z
  .strictObject({
    fee: id,
    amountMinor: z.number().int().positive().max(1000000000),
    date: pastDate,
    method: z.enum(["Cash", "Bank Transfer"]),
    reference: optional,
    idempotencyKey: z.uuid(),
  })
  .refine(
    (v) => v.method !== "Bank Transfer" || !!v.reference?.trim(),
    "Bank transfer reference is required",
  );
export const paymentSlip = z.strictObject({
  fee: id.transform((value) => value.toLowerCase()),
  amountMinor: z
    .string()
    .regex(/^\d{1,10}$/)
    .transform(Number)
    .pipe(z.number().int().positive().max(1000000000)),
  date: pastDate,
  reference: z.string().trim().min(1).max(120),
  submissionKey: z.uuid(),
});
export const paymentSlipReview = z.discriminatedUnion("decision", [
  z.strictObject({ decision: z.literal("Approved") }),
  z.strictObject({
    decision: z.literal("Rejected"),
    reason: z.string().trim().min(1).max(300),
  }),
]);
export const paymentSlipQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.enum(["Pending", "Approved", "Rejected"]).optional(),
});
export const examination = z.strictObject({
  class: id,
  name: text,
  date,
  maxMarks: z.number().positive().max(10000),
});
export const results = z
  .strictObject({
    revision: z.number().int().min(0),
    published: z.boolean(),
    results: z
      .array(
        z.strictObject({ student: id, mark: z.number().min(0).max(10000) }),
      )
      .min(1)
      .max(1000),
  })
  .refine(
    (v) => new Set(v.results.map((r) => r.student)).size === v.results.length,
    "Duplicate students",
  );
export const announcement = z
  .strictObject({
    title: text,
    content: z.string().trim().min(1).max(5000),
    audience: z.enum(["All", "Students", "Teachers", "Class"]),
    class: id.optional(),
    date,
    expiry: date.optional(),
  })
  .refine(
    (v) => !v.expiry || v.expiry >= v.date,
    "Expiry must follow publication date",
  )
  .refine(
    (v) => (v.audience === "Class") === !!v.class,
    "Class audience requires a class ID; other audiences must omit class",
  );
export const listQuery = z
  .strictObject({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    q: z.string().trim().max(100).optional(),
    class: id.optional(),
    student: id.optional(),
    from: date.optional(),
    to: date.optional(),
    role: z.enum(["admin", "teacher", "student"]).optional(),
    status: z.enum(["Active", "Inactive"]).optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, "Invalid date range");
export const validate =
  (schema, target = "body") =>
  (req, res, next) => {
    req.validated ??= {};
    req.validated[target] = schema.parse(req[target]);
    next();
  };
