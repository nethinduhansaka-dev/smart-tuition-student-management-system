import { createHash, randomUUID } from "node:crypto";
import {
  Announcement,
  Attendance,
  Class,
  Examination,
  Fee,
  Payment,
  Subject,
  User,
} from "../src/models/index.js";
import { paymentFingerprint } from "../src/modules/payments/service.js";
import { instituteToday } from "../src/utils/dates.js";
import * as validate from "../src/validators/index.js";

const digest = (value) => createHash("sha256").update(value).digest("hex");
// Stable ObjectIds identify demo records even in collections without a code.
const namespace = digest("stsms-demo").slice(0, 12);
const demoId = (key) => namespace + digest(key).slice(0, 12);
export const demoAdminId = demoId("admin");
export const demoAdminUsername = "demo.stsms.admin";

const firstNames = [
  "Ama",
  "Kasun",
  "Ayesha",
  "Dinuka",
  "Nethmi",
  "Faris",
  "Tharushi",
  "Ishan",
  "Kavindi",
  "Sahan",
  "Yasmin",
  "Vihanga",
  "Shalini",
  "Roshan",
  "Hiruni",
  "Pasindu",
  "Nivetha",
  "Akilan",
  "Sachini",
  "Imran",
];
const additionalFirstNames = [
  "Anjali",
  "Nuwan",
  "Lakshani",
  "Naveen",
  "Dilrangi",
];
const studentNames = [...firstNames, ...additionalFirstNames];
const surnames = [
  "Perera",
  "Fernando",
  "Jayasinghe",
  "Silva",
  "Ramanathan",
  "Wijesuriya",
  "Nazeer",
  "Karunaratne",
];
const teacherProfiles = [
  ["Dilani", "Female"],
  ["Chaminda", "Male"],
  ["Madhavi", "Female"],
  ["Pradeep", "Male"],
  ["Farzana", "Female"],
  ["Aravinth", "Male"],
  ["Nadeesha", "Female"],
  ["Ruwan", "Male"],
  ["Manori", "Female"],
  ["Jeevan", "Male"],
  ["Subashini", "Female"],
  ["Suresh", "Male"],
  ["Fathima", "Female"],
  ["Mohan", "Male"],
  ["Chathurika", "Female"],
  ["Lakmal", "Male"],
  ["Renuka", "Female"],
];
const locations = [
  ["Maharagama", "President's College"],
  ["Kottawa", "Dharmapala Vidyalaya"],
  ["Nugegoda", "Anula Vidyalaya"],
  ["Boralesgamuwa", "Boralesgamuwa Maha Vidyalaya"],
  ["Piliyandala", "Piliyandala Central College"],
  ["Homagama", "Homagama Maha Vidyalaya"],
  ["Dehiwala", "S. de S. Jayasinghe Central College"],
  ["Kesbewa", "Kesbewa Maha Vidyalaya"],
];
const juniorSubjects = ["MAT", "SCI", "ENG", "ICT"];
const seniorSubjects = ["CMA", "PHY", "ACC", "ECN"];
const subjectNames = {
  MAT: "Mathematics",
  SCI: "Science",
  ENG: "English",
  ICT: "Information and Communication Technology",
  CMA: "Combined Mathematics",
  PHY: "Physics",
  ACC: "Accounting",
  ECN: "Economics",
};
const schedule = [
  ["Monday", 1, "15:30", "17:00"],
  ["Tuesday", 2, "15:30", "17:00"],
  ["Wednesday", 3, "15:30", "17:00"],
  ["Thursday", 4, "15:30", "17:00"],
  ["Friday", 5, "15:30", "17:00"],
  ["Saturday", 6, "08:30", "10:00"],
  ["Saturday", 6, "10:30", "12:30"],
  ["Sunday", 0, "08:30", "10:30"],
];
const originalStudentCount = schedule.length * firstNames.length;
export const additionalDemoStudentIds = Array.from(
  { length: schedule.length * additionalFirstNames.length },
  (_, index) =>
    demoId(
      `demo.stsms.stu-${String(originalStudentCount + index + 1).padStart(4, "0")}`,
    ),
);
const sequence = (size) => Array.from({ length: size }, (_, i) => i);
const pad = (number, length = 2) => String(number).padStart(length, "0");
const phone = (number) => `+94 70 000 ${pad(number, 4)}`;
const dateOnly = (date) => date.toISOString().slice(0, 10);
const dateAt = (day) => new Date(`${day}T00:00:00+05:30`);
const timestamps = (day) => ({
  createdAt: dateAt(day),
  updatedAt: dateAt(day),
});

export function buildDemoData({ adminHash, participantHash }) {
  const today = instituteToday();
  const [year, month] = today.split("-").map(Number);
  const daysAgo = (offset) =>
    dateOnly(new Date(Date.parse(today) - offset * 86_400_000));
  const monthDay = (offset, day) =>
    dateOnly(new Date(Date.UTC(year, month - 1 - offset, day)));
  const admin = {
    _id: demoAdminId,
    username: demoAdminUsername,
    role: "admin",
    status: "Inactive",
    passwordHash: adminHash,
    profile: validate.profile.parse({
      name: "Isuri Abeysekara (Demo)",
      email: "demo.stsms.admin@example.test",
      phone: phone(1),
      gender: "Female",
      address: "High Level Road, Maharagama",
    }),
    ...timestamps(daysAgo(415)),
  };
  const makeAccount = (role, index, status, profile, registered) => {
    const username = `demo.stsms.${role === "student" ? "stu" : "tch"}-${pad(index + 1, 4)}`;
    return {
      _id: demoId(username),
      username,
      role,
      status,
      passwordHash: participantHash,
      profile: validate.profile.parse({
        ...profile,
        email: `${username}@example.test`,
      }),
      ...timestamps(registered),
    };
  };
  const studentsByGrade = schedule.map((_, group) =>
    studentNames.map((firstName, student) => {
      const index =
        student < firstNames.length
          ? group * firstNames.length + student
          : originalStudentCount +
            group * additionalFirstNames.length +
            (student - firstNames.length);
      const grade = group + 6;
      const surname = surnames[(group + student * 3) % surnames.length];
      const [town, school] = locations[(group + student) % locations.length];
      const registered = daysAgo(
        student < 2 ? 3 + (index % 15) : 262 + ((index * 7) % 130),
      );
      return makeAccount(
        "student",
        index,
        student === 19 ? "Inactive" : "Active",
        {
          name: `${firstName} ${surname}`,
          phone: phone(1000 + index),
          address: `${20 + index}, ${["Temple", "School", "Lake"][index % 3]} Road, ${town}`,
          dob: `${year - grade - 5}-${pad(1 + ((index * 5) % 12))}-${pad(1 + ((index * 3) % 28))}`,
          school,
          gender: student % 2 === 0 ? "Female" : "Male",
          grade: String(grade),
          medium:
            index % 6 === 0
              ? "English"
              : ["Sinhala", "Tamil"][Number([4, 6].includes(group))],
          guardian: `${["Anoma", "Sarath", "Meena", "Rizwan"][(student + group) % 4]} ${surname}`,
          guardianPhone: phone(2000 + index),
          relationship: student % 2 === 0 ? "Mother" : "Father",
        },
        registered,
      );
    }),
  );
  const subjects = Object.entries(subjectNames).map(([code, name]) => ({
    _id: demoId(`subject:${code}`),
    ...validate.subject.parse({
      code: `DEMO-STS-${code}`,
      name: `${name} (Demo)`,
    }),
  }));
  const teachers = [];
  const classes = [];
  const sessions = [];
  const fees = [];
  const payments = [];
  const exams = [];
  const announcements = [];

  function teacherFor(index, subject, status) {
    const [town] = locations[(index * 3) % locations.length];
    const [firstName, gender] = teacherProfiles[index % teacherProfiles.length];
    return makeAccount(
      "teacher",
      index,
      status,
      {
        name: `${firstName} ${surnames[Math.floor(index / 4) % surnames.length]}`,
        gender,
        phone: phone(3000 + index),
        address: `${55 + index}, Station Road, ${town}`,
        nationality: "Sri Lankan",
        qualification: [
          `BEd (${subject})`,
          `BSc, PGDE (${subject})`,
          `Diploma in Education (${subject})`,
        ][index % 3],
        experience: 3 + ((index * 7) % 19),
        specialisation: subject,
      },
      daysAgo(400 + index),
    );
  }

  for (const [
    group,
    [day, weekday, startTime, endTime],
  ] of schedule.entries()) {
    const grade = group + 6;
    const topics = grade < 12 ? juniorSubjects : seniorSubjects;
    for (const [slot, topic] of topics.entries()) {
      const code = `DEMO-STS-${grade}-${topic}`;
      const classId = demoId(`class:${code}`);
      const classIndex = classes.length;
      const teacher = teacherFor(classIndex, subjectNames[topic], "Active");
      teachers.push(teacher);
      const roster = studentsByGrade[group].filter(
        (_, student) => student % 4 === slot || (student + 1) % 4 === slot,
      );
      const status = group === 0 && slot === 3 ? "Inactive" : "Active";
      classes.push({
        _id: classId,
        ...validate.classBody.parse({
          code,
          name: `Grade ${grade} ${subjectNames[topic]} (Demo)`,
          subject: demoId(`subject:${topic}`),
          teacher: teacher._id,
          students: roster.map((student) => student._id),
          grade: String(grade),
          capacity: [18, 20, 24, 28][slot],
          room: `Room ${["A", "B", "C", "D"][slot]}`,
          day,
          startTime,
          endTime,
          status,
        }),
        ...timestamps(daysAgo(395 - (classIndex % 4))),
      });
      const latestLesson =
        1 +
        ((new Date(daysAgo(1)).getUTCDay() - weekday + 7) % 7) +
        (status === "Inactive" ? 28 : 0);
      for (const week of sequence(36)) {
        const date = daysAgo(latestLesson + week * 7);
        const entries = roster.flatMap((student, index) => {
          if (student.createdAt > dateAt(date)) return [];
          const pattern = (classIndex * 17 + week * 11 + index * 23) % 100;
          return [
            {
              student: student._id,
              status:
                pattern < 81 ? "Present" : pattern < 92 ? "Absent" : "Late",
            },
          ];
        });
        sessions.push({
          _id: demoId(`attendance:${code}:${week}`),
          ...validate.attendance.parse({ class: classId, date, entries }),
          recordedBy: teacher._id,
          ...timestamps(date),
        });
      }
      for (const term of sequence(2)) {
        const date = daysAgo(latestLesson + (term ? 13 : 3) * 7);
        const maxMarks = term ? 100 : 50;
        const published = term === 1 || classIndex % 5 !== 0;
        const results = roster
          .filter((student) => student.createdAt <= dateAt(date))
          .map((student, index) => ({
            student: student._id,
            mark: Math.round(
              (maxMarks *
                (42 + ((index * 13 + classIndex * 9 + term * 11) % 56))) /
                100,
            ),
          }));
        exams.push({
          _id: demoId(`exam:${code}:${term}`),
          ...validate.examination.parse({
            class: classId,
            name: term ? "Term assessment (Demo)" : "Revision quiz (Demo)",
            date,
            maxMarks,
          }),
          ...validate.results.parse({ revision: 1, published, results }),
          ...timestamps(date),
        });
      }
      for (const [index, student] of roster.entries()) {
        for (const offset of sequence(4)) {
          if (status === "Inactive" && offset === 0) continue;
          const dueDate = monthDay(offset, 10);
          if (student.createdAt > dateAt(dueDate)) continue;
          const amountMinor = (1800 + group * 200 + slot * 150) * 100;
          const pattern = classIndex * 19 + index * 13 + offset * 7;
          const date = monthDay(offset, 2 + (pattern % 22));
          const paidMinor =
            date > today ||
            student.createdAt > dateAt(date) ||
            pattern % 11 === 0
              ? 0
              : pattern % 8 === 0
                ? amountMinor / 2
                : amountMinor;
          const feeId = demoId(`fee:${code}:${student._id}:${offset}`);
          const monthStart = dateAt(monthDay(offset, 1));
          const assessed =
            student.createdAt > monthStart ? student.createdAt : monthStart;
          fees.push({
            _id: feeId,
            ...validate.fee.parse({
              student: student._id,
              class: classId,
              description: `Demo tuition · ${dueDate.slice(0, 7)}`,
              amountMinor,
              dueDate,
            }),
            paidMinor,
            createdBy: admin._id,
            createdAt: assessed,
            updatedAt: paidMinor ? dateAt(date) : assessed,
          });
          if (paidMinor) {
            const method = pattern % 3 === 0 ? "Cash" : "Bank Transfer";
            const payment = validate.payment.parse({
              fee: feeId,
              amountMinor: paidMinor,
              date,
              method,
              reference:
                method === "Bank Transfer"
                  ? `DEMO-STS-${pad(classIndex)}-${pad(index)}-${offset}`
                  : undefined,
              idempotencyKey: randomUUID(),
            });
            payments.push({
              _id: demoId(`payment:${feeId}`),
              ...payment,
              student: student._id,
              class: classId,
              recordedBy: admin._id,
              fingerprint: paymentFingerprint(admin._id, payment),
              ...timestamps(date),
            });
          }
        }
      }
      if (slot === 0) {
        announcements.push({
          title: `Grade ${grade} revision materials`,
          content: `Bring your ${subjectNames[topic]} workbook and completed practice paper to the ${day} lesson.`,
          audience: "Class",
          class: classId,
        });
      }
    }
  }
  teachers.push(
    teacherFor(teachers.length, "English", "Inactive"),
    teacherFor(teachers.length + 1, "Economics", "Inactive"),
  );
  announcements.unshift(
    {
      title: "Term timetable",
      content:
        "Check your class schedule before travelling. Weekend lessons open 15 minutes early.",
      audience: "All",
    },
    {
      title: "Monthly tuition payments",
      content:
        "Please include your student username in the bank transfer reference and retain your receipt.",
      audience: "All",
    },
    {
      title: "Revision clinic",
      content:
        "Bring one question from your practice paper to the next revision lesson.",
      audience: "Students",
    },
    {
      title: "Attendance register reminder",
      content:
        "Record attendance after each lesson and review late arrivals before submitting.",
      audience: "Teachers",
    },
  );
  const notices = announcements.map((announcement, index) => {
    const date = daysAgo(index);
    return {
      _id: demoId(`announcement:${index}`),
      ...validate.announcement.parse({
        ...announcement,
        title: `${announcement.title} (Demo)`,
        date,
        expiry: daysAgo(index === announcements.length - 1 ? 1 : -21 + index),
      }),
      author: admin._id,
      ...timestamps(date),
    };
  });
  return [
    [User, [admin, ...teachers, ...studentsByGrade.flat()]],
    [Subject, subjects],
    [Class, classes],
    [Attendance, sessions],
    [Fee, fees],
    [Payment, payments],
    [Examination, exams],
    [Announcement, notices],
  ];
}
