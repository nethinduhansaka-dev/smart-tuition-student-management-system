import mongoose from "mongoose";
const { Schema } = mongoose;
const ref = (model) => ({
  type: Schema.Types.ObjectId,
  ref: model,
  required: true,
});
const options = { timestamps: true, strict: "throw" };
const profile = new Schema(
  {
    name: { type: String, required: true },
    email: String,
    phone: String,
    address: String,
    dob: String,
    gender: String,
    school: String,
    grade: String,
    medium: String,
    guardian: String,
    guardianPhone: String,
    relationship: String,
    nic: String,
    nationality: String,
    qualification: String,
    experience: Number,
    specialisation: String,
  },
  { _id: false, strict: "throw" },
);
const userSchema = new Schema(
  {
    username: { type: String, unique: true, required: true },
    passwordHash: { type: String, required: true, select: false },
    lastLoginSession: { type: Schema.Types.ObjectId, select: false },
    profileImage: {
      type: String,
      default: null,
      match:
        /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}\.webp$/,
    },
    role: {
      type: String,
      enum: ["admin", "teacher", "student"],
      required: true,
    },
    status: { type: String, enum: ["Active", "Inactive"], default: "Active" },
    profile,
  },
  options,
);
userSchema.index({ role: 1, status: 1 });
export const User = mongoose.model("User", userSchema);
const sessionSchema = new Schema(
  {
    tokenHash: { type: String, unique: true, required: true },
    usedTokenHashes: { type: [String], default: undefined, select: false },
    user: ref("User"),
    expiresAt: { type: Date, required: true },
  },
  options,
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ user: 1 });
export const Session = mongoose.model("Session", sessionSchema);
export const Subject = mongoose.model(
  "Subject",
  new Schema(
    {
      code: { type: String, required: true, unique: true },
      name: { type: String, required: true, unique: true },
    },
    options,
  ),
);
const classSchema = new Schema(
  {
    code: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    subject: ref("Subject"),
    teacher: ref("User"),
    students: [{ type: Schema.Types.ObjectId, ref: "User" }],
    capacity: { type: Number, required: true, min: 1 },
    grade: String,
    room: String,
    day: String,
    startTime: String,
    endTime: String,
    status: { type: String, enum: ["Active", "Inactive"], default: "Active" },
    revision: { type: Number, default: 0 },
  },
  options,
);
classSchema.index({ teacher: 1 });
classSchema.index({ students: 1 });
export const Class = mongoose.model("Class", classSchema);
const attendanceSchema = new Schema(
  {
    class: ref("Class"),
    date: { type: String, required: true },
    entries: [
      {
        _id: false,
        student: ref("User"),
        status: {
          type: String,
          enum: ["Present", "Absent", "Late"],
          required: true,
        },
      },
    ],
    recordedBy: ref("User"),
    revision: { type: Number, default: 0 },
  },
  options,
);
attendanceSchema.index({ class: 1, date: 1 }, { unique: true });
export const Attendance = mongoose.model("Attendance", attendanceSchema);
const feeSchema = new Schema(
  {
    student: ref("User"),
    class: ref("Class"),
    description: { type: String, required: true },
    amountMinor: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
    },
    paidMinor: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    dueDate: String,
    createdBy: ref("User"),
  },
  options,
);
feeSchema.index({ student: 1, dueDate: 1 });
export const Fee = mongoose.model("Fee", feeSchema);
const paymentSchema = new Schema(
  {
    student: ref("User"),
    fee: ref("Fee"),
    class: ref("Class"),
    amountMinor: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
    },
    date: { type: String, required: true },
    method: { type: String, enum: ["Cash", "Bank Transfer"], required: true },
    reference: String,
    idempotencyKey: { type: String, required: true, unique: true },
    fingerprint: { type: String, required: true, select: false },
    recordedBy: ref("User"),
  },
  options,
);
paymentSchema.index({ student: 1, date: -1 });
export const Payment = mongoose.model("Payment", paymentSchema);
const paymentSlipSchema = new Schema(
  {
    student: ref("User"),
    fee: ref("Fee"),
    class: ref("Class"),
    amountMinor: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
    },
    date: { type: String, required: true },
    reference: { type: String, required: true },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
      required: true,
    },
    evidence: { type: Buffer, required: true, select: false },
    evidenceHash: { type: String, required: true, select: false },
    submissionKey: { type: String, required: true, select: false },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date,
    reason: String,
    payment: { type: Schema.Types.ObjectId, ref: "Payment" },
  },
  options,
);
paymentSlipSchema.index({ student: 1, submissionKey: 1 }, { unique: true });
paymentSlipSchema.index(
  { fee: 1 },
  { unique: true, partialFilterExpression: { status: "Pending" } },
);
paymentSlipSchema.index({ student: 1, createdAt: -1, _id: -1 });
paymentSlipSchema.index({ status: 1, createdAt: -1, _id: -1 });
export const PaymentSlip = mongoose.model("PaymentSlip", paymentSlipSchema);
const examSchema = new Schema(
  {
    class: ref("Class"),
    name: { type: String, required: true },
    date: { type: String, required: true },
    maxMarks: { type: Number, required: true, min: 1 },
    published: { type: Boolean, default: false },
    results: [
      {
        _id: false,
        student: ref("User"),
        mark: { type: Number, min: 0, required: true },
      },
    ],
    revision: { type: Number, default: 0 },
  },
  options,
);
examSchema.index({ class: 1, name: 1, date: 1 }, { unique: true });
export const Examination = mongoose.model("Examination", examSchema);
export const Announcement = mongoose.model(
  "Announcement",
  new Schema(
    {
      title: { type: String, required: true },
      content: { type: String, required: true },
      audience: {
        type: String,
        enum: ["All", "Students", "Teachers", "Class"],
        required: true,
      },
      class: { type: Schema.Types.ObjectId, ref: "Class" },
      date: { type: String, required: true },
      expiry: String,
      author: ref("User"),
    },
    options,
  ),
);
export const models = [
  User,
  Session,
  Subject,
  Class,
  Attendance,
  Fee,
  Payment,
  PaymentSlip,
  Examination,
  Announcement,
];
