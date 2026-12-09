import mongoose from "mongoose";
import { createHash, randomUUID } from "node:crypto";
import { connectDatabase, readDatabaseConfig } from "../src/config/database.js";
import { hashPassword } from "../src/modules/auth/passwords.js";
import { instituteToday } from "../src/utils/dates.js";
import {
  User,
  Subject,
  Class,
  Attendance,
  Fee,
  Payment,
  Examination,
  Announcement,
} from "../src/models/index.js";

const uri = "mongodb://127.0.0.1:27018/stsms?replicaSet=stsms-dev";
const database = readDatabaseConfig();
if (
  process.env.NODE_ENV === "production" ||
  database.target !== "local" ||
  database.uri !== uri
)
  throw new Error(
    "This seed requires the project's local development replica set.",
  );

const names = [
  "Nila Sen",
  "Ravi Silva",
  "Maya Perera",
  "Ashan Fernando",
  "Sara Dias",
  "Devin Silva",
  "Anika Sen",
  "Kiran Perera",
];
const today = instituteToday();

try {
  await connectDatabase(database);
  await mongoose.connection.transaction(async (session) => {
    if (await Class.exists({ code: "DEMO-MATH-10" }).session(session)) {
      console.log("Demo class already exists. Skipping seed.");
      return;
    }
    const admin = await User.findOne({
      role: "admin",
      status: "Active",
    }).session(session);
    if (!admin) throw new Error("Bootstrap an administrator before seeding.");
    const add = async (model, values) =>
      (await model.create([values], { session }))[0];
    const teachers = [],
      students = [];
    for (const [i, name] of names.entries()) {
      const role = i < 2 ? "teacher" : "student";
      const username = `demo.${role}${i < 2 ? i + 1 : i - 1}`;
      const user = await add(User, {
        username,
        role,
        passwordHash: await hashPassword("DemoTuition2026!"),
        profile: {
          name,
          email: `${username}@example.test`,
          phone: "0000000000",
        },
      });
      (role === "teacher" ? teachers : students).push(user._id);
    }
    for (const [i, topic] of ["Mathematics", "Science"].entries()) {
      const code = i === 0 ? "DEMO-MATH" : "DEMO-SCI";
      const subject = await add(Subject, { code, name: `Demo ${topic}` });
      const roster = students.slice(i, i + 5);
      const day = i === 0 ? "Saturday" : "Sunday";
      const lesson = new Date(today + "T00:00:00Z");
      lesson.setUTCDate(
        lesson.getUTCDate() -
          ((lesson.getUTCDay() - (i === 0 ? 6 : 0) + 7) % 7),
      );
      const date = lesson.toISOString().slice(0, 10);
      const group = await add(Class, {
        code: code + "-10",
        name: `Demo Grade 10 ${topic}`,
        grade: "10",
        subject: subject._id,
        teacher: teachers[i],
        students: roster,
        capacity: 20,
        room: `Room ${i + 1}`,
        day,
        startTime: "09:00",
        endTime: "11:00",
      });
      await add(Attendance, {
        class: group._id,
        date,
        recordedBy: teachers[i],
        entries: roster.map((student, j) => ({
          student,
          status: ["Present", "Late", "Present", "Absent", "Present"][j],
        })),
      });
      await add(Examination, {
        class: group._id,
        name: `${topic} revision quiz`,
        date,
        maxMarks: 100,
        published: i === 0,
        results: roster
          .filter((_, j) => j !== 3)
          .map((student, j) => ({ student, mark: 64 + j * 8 })),
      });
      for (const [j, student] of roster.entries()) {
        const amountMinor = [250000, 125000, 0][j % 3];
        const fee = await add(Fee, {
          class: group._id,
          student,
          description: "Demo tuition fee",
          amountMinor: 250000,
          paidMinor: amountMinor,
          dueDate: date,
          createdBy: admin._id,
        });
        if (amountMinor) {
          const method = "Cash";
          const fingerprint = createHash("sha256")
            .update(
              JSON.stringify([admin.id, fee.id, amountMinor, date, method, ""]),
            )
            .digest("hex");
          await add(Payment, {
            class: group._id,
            student,
            fee: fee._id,
            amountMinor,
            date,
            method,
            recordedBy: admin._id,
            fingerprint,
            idempotencyKey: randomUUID(),
          });
        }
      }
      await add(Announcement, {
        title: `${topic} revision materials`,
        content: "Bring your workbook to the next revision lesson.",
        audience: "Class",
        class: group._id,
        author: admin._id,
        date: today,
      });
    }
  });
} finally {
  await mongoose.disconnect();
}
