import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { decodeJwt, SignJWT } from "jose";
import mongoose from "mongoose";
import request from "supertest";
import sharp from "sharp";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { createApp } from "../src/app.js";
import { connectDatabase } from "../src/config/database.js";
import { createAccount } from "../src/modules/people/service.js";
import { rankExamResults } from "../src/modules/academic/ranking.js";
import { User, Fee, Payment, Session } from "../src/models/index.js";
const jwtSecret = randomBytes(32).toString("hex");
const origin = "http://localhost:5173";
const password = "Only-for-isolated-tests-123!";
let mongo,
  app,
  admin,
  teacher,
  otherTeacher,
  student,
  otherStudent,
  ids = {};
const write = (agent, method, path, body = {}) =>
  agent[method]("/api/v1" + path)
    .set("Origin", origin)
    .set("X-STSMS-Request", "1")
    .send(body);
const get = (agent, path) => agent.get("/api/v1" + path);
before(
  async () => {
    mongo = await MongoMemoryReplSet.create({
      binary: {
        downloadDir: new URL(
          "../.local-data/mongodb-binaries",
          import.meta.url,
        ).pathname.replace(/^\/(?=[A-Za-z]:)/, ""),
      },
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    await connectDatabase(mongo.getUri("stsms_test"));
    app = createApp({ origin, production: false, jwtSecret, sessionHours: 8 });
    for (const [name, role] of [
      ["admin", "admin"],
      ["teacher", "teacher"],
      ["otherTeacher", "teacher"],
      ["student", "student"],
      ["otherStudent", "student"],
    ]) {
      const u = await createAccount({
        username: name.toLowerCase(),
        password,
        role,
        profile: { name, email: name + "@example.test", phone: "+94710000000" },
      });
      ids[name] = u.id;
    }
    [admin, teacher, otherTeacher, student, otherStudent] = Array.from(
      { length: 5 },
      () => request.agent(app),
    );
    for (const [agent, username] of [
      [admin, "admin"],
      [teacher, "teacher"],
      [otherTeacher, "otherteacher"],
      [student, "student"],
      [otherStudent, "otherstudent"],
    ])
      assert.equal(
        (await write(agent, "post", "/auth/login", { username, password }))
          .status,
        200,
      );
  },
  { timeout: 900000 },
);
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
test("authentication: invalid/missing credentials, CSRF, cookies, logout and expiration", async () => {
  assert.equal((await get(request(app), "/students")).status, 401);
  assert.equal(
    (
      await write(request(app), "post", "/auth/login", {
        username: "admin",
        password: "wrong",
      })
    ).status,
    401,
  );
  assert.equal(
    (await write(request(app), "post", "/auth/login", {})).status,
    422,
  );
  assert.equal(
    (
      await request(app)
        .post("/api/v1/auth/login")
        .send({ username: "admin", password })
    ).status,
    403,
  );
  const agent = request.agent(app);
  const login = await write(agent, "post", "/auth/login", {
    username: "admin",
    password,
  });
  assert.match(login.headers["set-cookie"][0], /HttpOnly/);
  assert.match(login.headers["set-cookie"][0], /SameSite=Strict/);
  assert.equal(login.body.data.passwordHash, undefined);
  assert.equal((await get(agent, "/auth/me")).body.data.role, "admin");
  await write(agent, "post", "/auth/logout");
  assert.equal((await get(agent, "/auth/me")).status, 401);
  const raw = await User.findById(ids.admin).select("+passwordHash");
  assert.notEqual(raw.passwordHash, password);
  assert.match(raw.passwordHash, /^\$argon2id\$/);
  await write(agent, "post", "/auth/login", { username: "admin", password });
  await Session.updateMany({ user: ids.admin }, { expiresAt: new Date(0) });
  assert.equal((await get(agent, "/auth/me")).status, 401);
  await write(admin, "post", "/auth/login", { username: "admin", password });
});
const authCookie = (response, name) =>
  response.headers["set-cookie"]
    ?.find((header) => header.startsWith(name + "="))
    ?.split(";")[0];

test("JWT cookies, refresh rotation and immediate revocation cover all three roles", async () => {
  const api = request(
    createApp({ origin, production: false, sessionHours: 8, jwtSecret }),
  );
  for (const role of ["admin", "teacher", "student"]) {
    const signedIn = await write(api, "post", "/auth/login", {
      username: role,
      password,
    });
    assert.equal(signedIn.status, 200);
    const access = authCookie(signedIn, "stsms_access");
    const refresh = authCookie(signedIn, "stsms_refresh");
    assert.ok(access && refresh);
    const claims = decodeJwt(access.slice("stsms_access=".length));
    assert.equal(claims.sub, ids[role]);
    assert.equal(claims.exp - claims.iat, 600);
    assert.equal(claims.aud, origin);
    assert.equal(claims.role, undefined);
    assert.equal(
      (await get(api, "/auth/me").set("Cookie", access)).body.data.role,
      role,
    );
    assert.equal(
      (await get(api, "/auth/me").set("Cookie", refresh)).status,
      401,
    );
    const rotated = await write(api, "post", "/auth/refresh").set(
      "Cookie",
      refresh,
    );
    assert.equal(rotated.status, 200);
    const replacement = authCookie(rotated, "stsms_refresh");
    assert.notEqual(replacement, refresh);
    const replay = await write(api, "post", "/auth/refresh").set(
      "Cookie",
      refresh,
    );
    assert.equal(replay.status, 401);
    assert.equal(
      (
        await get(api, "/auth/me").set(
          "Cookie",
          authCookie(rotated, "stsms_access"),
        )
      ).status,
      401,
    );
    assert.equal(
      (await write(api, "post", "/auth/refresh").set("Cookie", replacement))
        .status,
      401,
    );
  }
});

test("expired access, concurrent refresh, HTTPS cookie flags and logout fail closed", async () => {
  const api = request(
    createApp({ origin, production: false, sessionHours: 8, jwtSecret }),
  );
  const login = () =>
    write(api, "post", "/auth/login", { username: "student", password });
  const signedIn = await login();
  const access = authCookie(signedIn, "stsms_access");
  const refresh = authCookie(signedIn, "stsms_refresh");
  const claims = decodeJwt(access.slice("stsms_access=".length));
  const expired = await new SignJWT({ sid: claims.sid })
    .setProtectedHeader({ alg: "HS256", typ: "stsms-access+jwt" })
    .setIssuer("stsms-api")
    .setAudience(origin)
    .setSubject(claims.sub)
    .setIssuedAt(claims.iat - 602)
    .setExpirationTime(claims.iat - 2)
    .sign(Buffer.from(jwtSecret, "hex"));
  const expiredResponse = await get(api, "/auth/me").set(
    "Cookie",
    "stsms_access=" + expired,
  );
  assert.equal(expiredResponse.status, 401);
  assert.equal(expiredResponse.body.error.code, "ACCESS_REFRESH_REQUIRED");
  const [header, payload, signature] = access
    .slice("stsms_access=".length)
    .split(".");
  const invalidSignature =
    (signature[0] === "A" ? "B" : "A") + signature.slice(1);
  assert.equal(
    (
      await get(api, "/auth/me").set(
        "Cookie",
        `stsms_access=${header}.${payload}.${invalidSignature}`,
      )
    ).status,
    401,
  );
  assert.equal(
    (await get(api, "/auth/me").set("Cookie", "stsms_access=invalid")).body
      .error.code,
    "UNAUTHENTICATED",
  );
  assert.equal(
    (await api.post("/api/v1/auth/refresh").set("Cookie", refresh)).status,
    403,
  );

  const simultaneous = await Promise.all([
    write(api, "post", "/auth/refresh").set("Cookie", refresh),
    write(api, "post", "/auth/refresh").set("Cookie", refresh),
  ]);
  assert.deepEqual(
    simultaneous.map((response) => response.status).sort(),
    [200, 401],
  );
  const winner = simultaneous.find((response) => response.status === 200);
  assert.equal(
    (
      await get(api, "/auth/me").set(
        "Cookie",
        authCookie(winner, "stsms_access"),
      )
    ).status,
    401,
  );

  const secureOrigin = "https://school.example.test";
  const prod = request(
    createApp({
      origin: secureOrigin,
      production: true,
      sessionHours: 8,
      jwtSecret,
    }),
  );
  const prodLogin = await write(prod, "post", "/auth/login", {
    username: "student",
    password,
  }).set("Origin", secureOrigin);
  assert.equal(prodLogin.status, 200);
  for (const name of ["stsms_access", "stsms_refresh"]) {
    const header = prodLogin.headers["set-cookie"].find((cookie) =>
      cookie.startsWith(name + "="),
    );
    assert.match(header, /; HttpOnly; Secure; SameSite=Strict/);
    assert.match(
      header,
      name === "stsms_access" ? /Path=\/api\/v1;/ : /Path=\/api\/v1\/auth;/,
    );
  }
  const gone = await write(prod, "post", "/auth/logout")
    .set("Origin", secureOrigin)
    .set("Cookie", authCookie(prodLogin, "stsms_refresh"));
  assert.equal(gone.status, 200);
  assert.equal(
    (
      await get(prod, "/auth/me").set(
        "Cookie",
        authCookie(prodLogin, "stsms_access"),
      )
    ).status,
    401,
  );
});

test("a valid legacy account is migrated to Argon2id at sign-in", async () => {
  const old = await createAccount({
    username: "legacy-jwt-test",
    role: "student",
    password,
    profile: { name: "Legacy fixture" },
  });
  const salt = randomBytes(16).toString("hex");
  const legacy = scryptSync(password, salt, 64, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 192 * 1024 * 1024,
  }).toString("hex");
  await User.updateOne(
    { _id: old.id },
    { $set: { passwordHash: `scrypt$${salt}$${legacy}` } },
  );
  const api = request(
    createApp({ origin, production: false, sessionHours: 8, jwtSecret }),
  );
  assert.equal(
    (
      await write(api, "post", "/auth/login", {
        username: old.username,
        password,
      })
    ).status,
    200,
  );
  assert.match(
    (await User.findById(old.id).select("+passwordHash")).passwordHash,
    /^\$argon2id\$/,
  );
});
test("accounts: administrator creation, strict validation, duplicate username and privacy", async () => {
  const body = {
    username: "new-student",
    password,
    role: "student",
    profile: {
      name: "New Student",
      email: "new@example.test",
      phone: "+94710000001",
    },
  };
  const created = await write(admin, "post", "/users", body);
  assert.equal(created.status, 201);
  ids.newStudent = created.body.data.id;
  assert.equal((await write(admin, "post", "/users", body)).status, 409);
  assert.equal((await write(student, "post", "/users", body)).status, 403);
  assert.equal(
    (await write(admin, "post", "/users", { ...body, username: { $ne: null } }))
      .status,
    422,
  );
  assert.equal(
    (await write(admin, "patch", `/users/${ids.student}`, { role: "admin" }))
      .status,
    422,
  );
  assert.equal(
    (await get(student, `/students/${ids.otherStudent}`)).status,
    404,
  );
  assert.equal(
    (await get(student, "/students?student=" + ids.otherStudent)).status,
    404,
  );
  assert.equal((await get(student, "/users")).status, 403);
  assert.equal((await get(admin, "/students/not-an-id")).status, 422);
});
test("classes: references, schedule, enrollment, capacity and assignment scoping", async () => {
  const subject = await write(admin, "post", "/subjects", {
    code: "MATH",
    name: "Mathematics",
  });
  assert.equal(subject.status, 201);
  ids.subject = subject.body.data.id;
  const body = {
    code: "CLASS-1",
    name: "Mathematics class",
    subject: ids.subject,
    teacher: ids.teacher,
    capacity: 2,
    room: "A",
    day: "Monday",
    startTime: "08:00",
    endTime: "10:00",
    students: [ids.student],
  };
  assert.equal(
    (await write(admin, "post", "/classes", { ...body, teacher: ids.student }))
      .status,
    422,
  );
  assert.equal(
    (await write(admin, "post", "/classes", { ...body, endTime: "07:00" }))
      .status,
    422,
  );
  const created = await write(admin, "post", "/classes", body);
  assert.equal(created.status, 201);
  ids.class = created.body.data.id;
  assert.equal(
    (
      await write(admin, "post", `/classes/${ids.class}/enrollments`, {
        student: ids.student,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await write(admin, "post", `/classes/${ids.class}/enrollments`, {
        student: ids.otherStudent,
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await write(admin, "post", `/classes/${ids.class}/enrollments`, {
        student: ids.newStudent,
      })
    ).status,
    409,
  );
  assert.equal((await get(otherTeacher, `/classes/${ids.class}`)).status, 404);
  const roster = await get(teacher, "/students");
  assert.equal(roster.body.data.length, 2);
  assert.equal(roster.body.data[0].profile.email, undefined);
  assert.equal(
    (await get(student, `/classes/${ids.class}`)).body.data.students,
    undefined,
  );
});
test("attendance: enrolled roster, assignment denial, date validation, revision conflicts and own-only retrieval", async () => {
  const body = {
    class: ids.class,
    date: "2026-01-01",
    entries: [
      { student: ids.student, status: "Present" },
      { student: ids.otherStudent, status: "Absent" },
    ],
  };
  assert.equal(
    (await write(otherTeacher, "put", "/attendance", body)).status,
    404,
  );
  assert.equal((await write(student, "put", "/attendance", body)).status, 403);
  assert.equal(
    (
      await write(teacher, "put", "/attendance", {
        ...body,
        date: "2026-02-30",
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await write(teacher, "put", "/attendance", {
        ...body,
        entries: [{ student: ids.newStudent, status: "Present" }],
      })
    ).status,
    422,
  );
  assert.equal((await write(teacher, "put", "/attendance", body)).status, 200);
  assert.equal((await write(teacher, "put", "/attendance", body)).status, 409);
  assert.equal(
    (await write(teacher, "put", "/attendance", { ...body, revision: 0 }))
      .status,
    200,
  );
  const own = await get(student, "/attendance");
  assert.equal(own.body.data.length, 1);
  assert.equal(own.body.data[0].entries.length, 1);
  assert.equal(own.body.data[0].entries[0].student, ids.student);
});
test("payments: atomic balances, idempotency, concurrent retries, overpayments and receipt privacy", async () => {
  const obligation = {
    student: ids.student,
    class: ids.class,
    description: "Explicit test fee",
    amountMinor: 100000,
    dueDate: "2026-01-01",
  };
  assert.equal(
    (await write(admin, "post", "/fees", { ...obligation, amountMinor: 1.5 }))
      .status,
    422,
  );
  const f = await write(admin, "post", "/fees", obligation);
  assert.equal(f.status, 201);
  ids.fee = f.body.data.id;
  const p = {
    fee: ids.fee,
    amountMinor: 40000,
    date: "2026-01-01",
    method: "Cash",
    idempotencyKey: randomUUID(),
  };
  assert.equal((await write(student, "post", "/payments", p)).status, 403);
  assert.equal(
    (await write(admin, "post", "/payments", { ...p, amountMinor: 0 })).status,
    422,
  );
  const [first, again] = await Promise.all([
    write(admin, "post", "/payments", p),
    write(admin, "post", "/payments", p),
  ]);
  assert.equal(first.status, 201);
  assert.equal(again.status, 201);
  assert.equal(first.body.data.id, again.body.data.id);
  ids.payment = first.body.data.id;
  assert.equal(await Payment.countDocuments({ fee: ids.fee }), 1);
  assert.equal((await Fee.findById(ids.fee)).paidMinor, 40000);
  assert.equal(
    (await write(admin, "post", "/payments", { ...p, amountMinor: 30000 }))
      .status,
    409,
  );
  assert.equal(
    (
      await write(admin, "post", "/payments", {
        ...p,
        idempotencyKey: randomUUID(),
        amountMinor: 70000,
      })
    ).status,
    409,
  );
  assert.equal((await Fee.findById(ids.fee)).paidMinor, 40000);
  assert.equal(
    (await get(student, `/payments/${ids.payment}/receipt`)).body.data
      .amountMinor,
    40000,
  );
  assert.equal(
    (await get(otherStudent, `/payments/${ids.payment}/receipt`)).status,
    404,
  );
  assert.equal((await get(teacher, "/payments")).status, 403);
});
test("documents validate filters and enforce the same role and record scopes as the API", async () => {
  const path = `/documents/payment-receipt?payment=${ids.payment}`;
  const catalog = (await get(teacher, "/documents")).body.data;
  assert.ok(catalog.some(({ key }) => key === "class-roster"));
  assert.ok(!catalog.some(({ key }) => key === "payment-receipt"));
  assert.equal((await get(request(app), path)).status, 401);
  assert.equal((await get(teacher, path)).status, 403);
  assert.equal((await get(otherStudent, path)).status, 404);
  assert.equal(
    (await get(otherTeacher, `/documents/class-roster?class=${ids.class}`))
      .status,
    404,
  );
  assert.equal(
    (
      await get(
        student,
        `/documents/student-profile?student=${ids.otherStudent}`,
      )
    ).status,
    404,
  );
  assert.equal(
    (await get(admin, "/documents/fee-invoice?fee=invalid")).status,
    422,
  );
  assert.equal(
    (
      await get(
        admin,
        "/documents/daily-attendance?from=2026-02-01&to=2026-01-01",
      )
    ).status,
    422,
  );
  const pdf = await get(student, path)
    .buffer(true)
    .parse((res, done) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => done(null, Buffer.concat(chunks)));
      res.on("error", done);
    });
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers["content-type"], /^application\/pdf/);
  assert.equal(
    pdf.headers["content-disposition"],
    `inline; filename="Ziyora_Payment_Receipt_${ids.payment}.pdf"`,
  );
  assert.equal(pdf.headers["cache-control"], "no-store");
  assert.match(pdf.body.subarray(0, 8).toString(), /^%PDF-/);
});
test("exam ranks keep the original result order and give tied marks the same position", () => {
  const results = [
    { student: "low", mark: 0 },
    { student: "top", mark: 49.5 },
    { student: "middle", mark: 35.5 },
    { student: "tied", mark: 49.5 },
  ];
  assert.deepEqual(
    rankExamResults(results),
    results.map((result, i) => ({ ...result, rank: [4, 1, 3, 1][i] })),
  );
  assert.equal(results[0].rank, undefined);
  assert.deepEqual(rankExamResults([]), []);
});

test("examinations: maximum marks, teacher-only publication, private ranks and stale edits", async () => {
  const e = await write(admin, "post", "/examinations", {
    class: ids.class,
    name: "Test",
    date: "2026-01-01",
    maxMarks: 50,
  });
  assert.equal(e.status, 201);
  ids.exam = e.body.data.id;
  const body = {
    revision: 0,
    published: false,
    results: [
      { student: ids.student, mark: 40 },
      { student: ids.otherStudent, mark: 30 },
    ],
  };
  assert.equal(
    (
      await write(
        otherTeacher,
        "put",
        `/examinations/${ids.exam}/results`,
        body,
      )
    ).status,
    404,
  );
  assert.equal(
    (await write(admin, "put", `/examinations/${ids.exam}/results`, body))
      .status,
    403,
  );
  assert.equal(
    (
      await write(teacher, "put", `/examinations/${ids.exam}/results`, {
        ...body,
        results: [{ student: ids.student, mark: 51 }],
      })
    ).status,
    422,
  );
  assert.equal(
    (await write(teacher, "put", `/examinations/${ids.exam}/results`, body))
      .status,
    200,
  );
  const draft = (await get(teacher, `/examinations/${ids.exam}`)).body.data;
  assert.equal(draft.rankedCount, undefined);
  assert.ok(draft.results.every((result) => result.rank === undefined));
  assert.equal((await get(student, "/examinations")).body.data.length, 0);
  assert.equal(
    (
      await write(teacher, "put", `/examinations/${ids.exam}/results`, {
        ...body,
        published: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await write(teacher, "put", `/examinations/${ids.exam}/results`, {
        ...body,
        revision: 1,
        published: true,
      })
    ).status,
    200,
  );
  const own = await get(student, "/examinations");
  assert.equal(own.body.data[0].rankedCount, 2);
  assert.deepEqual(own.body.data[0].results, [
    { student: ids.student, mark: 40, rank: 1 },
  ]);
  const examPath = `/examinations/${ids.exam}`;
  const other = (await get(otherStudent, examPath)).body.data;
  assert.equal(other.rankedCount, 2);
  assert.deepEqual(other.results, [
    { student: ids.otherStudent, mark: 30, rank: 2 },
  ]);
  assert.equal((await get(otherTeacher, examPath)).status, 404);
  assert.equal(
    (await get(student, `/examinations?student=${ids.otherStudent}`)).status,
    404,
  );
  const filtered = (
    await get(admin, `/examinations?student=${ids.otherStudent}`)
  ).body.data[0];
  assert.equal(filtered.rankedCount, 2);
  assert.deepEqual(filtered.results, other.results);
  const full = (await get(teacher, examPath)).body.data;
  assert.deepEqual(
    full.results.map((r) => r.rank),
    [1, 2],
  );
});
test("student card records require staff access and keep finance administrator-only", async () => {
  const path = `/students/${ids.student}/record`;
  assert.equal((await get(request(app), path)).status, 401);
  assert.equal((await get(student, path)).status, 403);
  assert.equal((await get(otherTeacher, path)).status, 404);
  assert.equal((await get(otherTeacher, path + "/photo")).status, 404);
  assert.equal((await get(admin, "/students/not-an-id/record")).status, 422);
  const scoped = await get(teacher, path);
  assert.equal(scoped.status, 200);
  const teacherRecord = scoped.body.data;
  assert.equal(teacherRecord.student.id, ids.student);
  assert.ok(teacherRecord.student.profile.email);
  assert.equal(teacherRecord.student.passwordHash, undefined);
  assert.deepEqual(
    teacherRecord.classes.map((group) => group.id),
    [ids.class],
  );
  assert.equal(teacherRecord.attendance.length, 1);
  assert.equal(teacherRecord.attendance[0].class, ids.class);
  assert.equal(teacherRecord.results.length, 1);
  assert.ok(Number.isFinite(teacherRecord.results[0].mark));
  assert.equal(teacherRecord.finance, undefined);
  const authorized = await get(admin, path);
  assert.equal(authorized.status, 200);
  assert.equal(authorized.headers["cache-control"], "no-store");
  assert.equal(authorized.body.data.finance.fees[0].id, ids.fee);
  assert.equal(authorized.body.data.finance.payments[0].id, ids.payment);
  assert.equal(authorized.body.data.finance.payments[0].fingerprint, undefined);
  const card = await get(
    student,
    `/documents/student-id-card?student=${ids.student}`,
  );
  assert.equal(card.status, 200);
  assert.match(card.headers["content-type"], /^application\/pdf/);
  assert.match(
    card.headers["content-disposition"],
    /Ziyora-Student-ID-student\.pdf/,
  );
  const idCardPath = `/students/${ids.student}/id-card`;
  const ownerCard = await get(student, idCardPath);
  assert.equal(ownerCard.status, 200);
  assert.equal(ownerCard.body.data.academicYear, null);
  assert.equal(ownerCard.body.data.scanUrl, `${origin}/scan/${ids.student}`);
  assert.equal((await get(admin, idCardPath)).status, 200);
  assert.equal((await get(otherStudent, idCardPath)).status, 404);
  assert.equal((await get(teacher, idCardPath)).status, 403);
  assert.equal(
    (
      await get(
        otherStudent,
        `/documents/student-id-card?student=${ids.student}`,
      )
    ).status,
    404,
  );
  assert.equal(
    (await get(teacher, `/documents/student-id-card?student=${ids.student}`))
      .status,
    403,
  );
});
test("announcements and reports: audience, validation, accurate financial totals and scope", async () => {
  const body = {
    title: "Class notice",
    content: "Schedule information",
    audience: "Class",
    class: ids.class,
    date: "2026-01-01",
  };
  assert.equal(
    (await write(otherTeacher, "post", "/announcements", body)).status,
    404,
  );
  assert.equal(
    (
      await write(teacher, "post", "/announcements", {
        ...body,
        audience: "All",
        class: undefined,
      })
    ).status,
    403,
  );
  assert.equal(
    (await write(teacher, "post", "/announcements", body)).status,
    201,
  );
  assert.equal((await get(student, "/announcements")).body.data.length, 1);
  const totals = (await get(admin, "/reports/dashboard")).body.data;
  assert.equal(totals.finance.collectedMinor, 40000);
  assert.equal(totals.finance.outstandingMinor, 60000);
  assert.equal(
    (await get(otherStudent, "/reports/dashboard")).body.data.finance
      .collectedMinor,
    0,
  );
  assert.equal((await get(teacher, "/reports/payments")).status, 403);
  assert.equal(
    (await get(admin, "/reports/payments?from=2026-02-01&to=2026-01-01"))
      .status,
    422,
  );
  assert.equal((await get(admin, "/students?limit=101")).status, 422);
});

test("filtered notices cannot reveal future/expired announcements and record IDs stay scoped", async () => {
  const future = {
    title: "Future private schedule",
    content: "Not published yet",
    audience: "All",
    date: "2099-01-01",
  };
  const r = await write(admin, "post", "/announcements", future);
  assert.equal(r.status, 201);
  assert.equal(
    (await get(student, `/announcements/${r.body.data.id}`)).status,
    404,
  );
  assert.equal(
    (await get(student, "/announcements?from=2099-01-01&to=2099-12-31")).body
      .data.length,
    0,
  );
  assert.equal(
    (await get(student, "/announcements?q=Future")).body.data.length,
    0,
  );
  const scoped = await get(teacher, `/attendance?student=${ids.otherStudent}`);
  assert.equal(scoped.body.data[0].entries.length, 1);
  assert.equal(scoped.body.data[0].entries[0].student, ids.otherStudent);
  assert.equal(
    (await get(teacher, `/students?class=${ids.class}`)).body.data.length,
    2,
  );
  assert.equal(
    (await get(teacher, "/students?q=student%40example.test")).body.data.length,
    0,
  );
});
test("payment slips keep evidence private and only approval posts a payment", async () => {
  const fee = await write(admin, "post", "/fees", {
    student: ids.student,
    class: ids.class,
    description: "Payment slip test fee",
    amountMinor: 100000,
  });
  assert.equal(fee.status, 201);
  const feeId = fee.body.data.id;
  const proof = await sharp({
    create: { width: 40, height: 24, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const upload = (agent, fields = {}, bytes = proof) =>
    agent
      .post("/api/v1/payment-slips")
      .set("Origin", origin)
      .set("X-STSMS-Request", "1")
      .field({
        fee: feeId,
        date: "2026-01-01",
        amountMinor: "25000",
        reference: "SLIP-01",
        submissionKey: randomUUID(),
        ...fields,
      })
      .attach("slip", bytes, {
        filename: "proof.png",
        contentType: "image/png",
      });
  assert.equal((await upload(otherStudent)).status, 404);
  assert.equal((await upload(admin)).status, 403);
  assert.equal(
    (await upload(student, {}, Buffer.from("invalid image"))).status,
    422,
  );
  assert.equal((await upload(student, { amountMinor: "100001" })).status, 409);
  const key = randomUUID();
  const attempts = await Promise.all([
    upload(student, { submissionKey: key }),
    upload(student, { submissionKey: key }),
  ]);
  assert.deepEqual(
    attempts.map((response) => response.status).sort(),
    [200, 201],
  );
  const first = attempts[0].body.data;
  assert.equal(first.id, attempts[1].body.data.id);
  assert.equal(first.status, "Pending");
  assert.equal(first.evidence, undefined);
  assert.equal(
    (await upload(student, { submissionKey: key, amountMinor: "26000" }))
      .status,
    409,
  );
  assert.equal((await upload(student)).body.error.code, "PENDING_SLIP");
  assert.equal(await Payment.countDocuments({ fee: feeId }), 0);
  assert.equal((await Fee.findById(feeId)).paidMinor, 0);
  const evidence = `/payment-slips/${first.id}/evidence`;
  assert.equal((await get(otherStudent, evidence)).status, 404);
  assert.equal((await get(teacher, evidence)).status, 403);
  assert.equal((await get(otherStudent, "/payment-slips")).body.meta.total, 0);
  for (const agent of [student, admin]) {
    const image = await get(agent, evidence);
    assert.equal(image.status, 200);
    assert.match(image.headers["content-type"], /^image\/webp/);
    assert.equal(image.headers["cache-control"], "no-store");
  }
  const review = (agent, id, body) =>
    write(agent, "patch", `/payment-slips/${id}/review`, body);
  assert.equal(
    (await review(student, first.id, { decision: "Approved" })).status,
    403,
  );
  assert.equal(
    (await review(admin, first.id, { decision: "Rejected" })).status,
    422,
  );
  const rejection = await review(admin, first.id, {
    decision: "Rejected",
    reason: "Reference is unreadable.",
  });
  assert.equal(rejection.status, 200);
  assert.equal(
    (await get(student, "/payment-slips?status=Rejected")).body.data[0].reason,
    "Reference is unreadable.",
  );
  assert.equal(await Payment.countDocuments({ fee: feeId }), 0);
  const replacement = await upload(student);
  assert.equal(replacement.status, 201);
  const id = replacement.body.data.id;
  const approvals = await Promise.all([
    review(admin, id, { decision: "Approved" }),
    review(admin, id, { decision: "Approved" }),
  ]);
  assert.deepEqual(
    approvals.map((response) => response.status),
    [200, 200],
  );
  const payment = approvals[0].body.data.payment;
  assert.equal(approvals[1].body.data.payment, payment);
  assert.equal(await Payment.countDocuments({ fee: feeId }), 1);
  assert.equal((await Fee.findById(feeId)).paidMinor, 25000);
  assert.equal(
    (await get(student, `/payments/${payment}/receipt`)).status,
    200,
  );
  assert.equal(
    (await upload(student)).body.error.code,
    "TRANSFER_ALREADY_RECORDED",
  );
  const later = await upload(student, {
    reference: "SLIP-02",
    amountMinor: "75000",
  });
  assert.equal(later.status, 201);
  assert.equal(
    (
      await write(admin, "post", "/payments", {
        fee: feeId,
        amountMinor: 30000,
        date: "2026-01-01",
        method: "Cash",
        idempotencyKey: randomUUID(),
      })
    ).status,
    201,
  );
  const stale = await review(admin, later.body.data.id, {
    decision: "Approved",
  });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.code, "OVERPAYMENT");
  assert.equal(
    (await get(student, "/payment-slips?status=Pending")).body.data[0].id,
    later.body.data.id,
  );
  assert.equal((await Fee.findById(feeId)).paidMinor, 55000);
});

test("catalogue edits and notice updates/deletion enforce administrator and author permissions", async () => {
  const subject = await write(admin, "post", "/subjects", {
    code: "EDIT",
    name: "Before edit",
  });
  const subjectPath = `/subjects/${subject.body.data.id}`;
  assert.equal(
    (
      await write(teacher, "put", subjectPath, {
        code: "EDIT",
        name: "Not allowed",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await write(admin, "put", subjectPath, {
        code: "EDIT",
        name: "After edit",
      })
    ).status,
    200,
  );
  assert.equal((await get(admin, subjectPath)).body.data.name, "After edit");
  const body = {
    title: "Editable notice",
    content: "Original text",
    audience: "Class",
    class: ids.class,
    date: "2026-01-01",
  };
  const notice = await write(admin, "post", "/announcements", body);
  const path = `/announcements/${notice.body.data.id}`;
  assert.equal((await write(teacher, "put", path, body)).status, 404);
  assert.equal(
    (await write(admin, "put", path, { ...body, content: "Updated text" }))
      .status,
    200,
  );
  assert.equal((await get(student, path)).body.data.content, "Updated text");
  assert.equal((await write(teacher, "delete", path)).status, 403);
  assert.equal((await write(admin, "delete", path)).status, 200);
  assert.equal((await get(admin, path)).status, 404);
  assert.equal((await write(admin, "delete", path)).status, 404);
});

test("class reassignment immediately blocks the previous teacher and preserves history", async () => {
  const c = (await get(admin, `/classes/${ids.class}`)).body.data;
  const body = Object.fromEntries(
    [
      "code",
      "name",
      "subject",
      "teacher",
      "students",
      "capacity",
      "grade",
      "room",
      "day",
      "startTime",
      "endTime",
      "status",
    ]
      .filter((k) => c[k] !== undefined)
      .map((k) => [k, c[k]]),
  );
  assert.equal(
    (
      await write(admin, "put", `/classes/${ids.class}`, {
        ...body,
        teacher: ids.otherTeacher,
      })
    ).status,
    200,
  );
  assert.equal((await get(teacher, `/examinations/${ids.exam}`)).status, 404);
  assert.equal(
    (
      await write(teacher, "put", "/attendance", {
        class: ids.class,
        date: "2026-01-02",
        entries: [{ student: ids.student, status: "Present" }],
      })
    ).status,
    404,
  );
  assert.equal(
    (await get(otherTeacher, `/examinations/${ids.exam}`)).status,
    200,
  );
  assert.equal(
    (
      await write(admin, "put", `/classes/${ids.class}`, {
        ...body,
        students: [],
      })
    ).status,
    409,
  );
});
test("deactivation revokes sessions; self-deactivation and role escalation are rejected", async () => {
  assert.equal(
    (await write(admin, "patch", `/users/${ids.admin}`, { status: "Inactive" }))
      .status,
    409,
  );
  assert.equal(
    (
      await write(student, "patch", `/users/${ids.student}`, {
        status: "Inactive",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await write(admin, "patch", `/users/${ids.otherStudent}`, {
        status: "Inactive",
      })
    ).status,
    200,
  );
  assert.equal((await get(otherStudent, "/auth/me")).status, 401);
  const fresh = request.agent(
    createApp({ origin, production: false, jwtSecret, sessionHours: 8 }),
  );
  assert.equal(
    (
      await write(fresh, "post", "/auth/login", {
        username: "otherstudent",
        password,
      })
    ).status,
    401,
  );
});
test("password changes revoke all sessions and require the existing password", async () => {
  const freshApp = createApp({
    origin,
    production: false,
    jwtSecret,
    sessionHours: 8,
  });
  const one = request.agent(freshApp);
  const two = request.agent(freshApp);
  await write(one, "post", "/auth/login", { username: "student", password });
  await write(two, "post", "/auth/login", { username: "student", password });
  assert.equal(
    (
      await write(one, "post", "/auth/password", {
        currentPassword: "wrong",
        password: "replacement-test-password-456",
      })
    ).status,
    401,
  );
  await write(one, "post", "/auth/login", { username: "student", password });
  assert.equal(
    (
      await write(one, "post", "/auth/password", {
        currentPassword: password,
        password: "replacement-test-password-456",
      })
    ).status,
    200,
  );
  assert.equal((await get(two, "/auth/me")).status, 401);
  assert.equal(
    (await write(one, "post", "/auth/login", { username: "student", password }))
      .status,
    401,
  );
  assert.equal(
    (
      await write(one, "post", "/auth/login", {
        username: "student",
        password: "replacement-test-password-456",
      })
    ).status,
    200,
  );
});
test("security headers, payload limits, strict queries and login throttling", async () => {
  const health = await get(request(app), "/health");
  assert.equal(health.status, 200);
  assert.equal(health.headers["x-content-type-options"], "nosniff");
  assert.equal(health.headers["cache-control"], "no-store");
  assert.equal((await get(admin, "/students?unexpected=1")).status, 422);
  assert.equal(
    (
      await write(admin, "post", "/subjects", {
        code: "LARGE",
        name: "x".repeat(300000),
      })
    ).status,
    413,
  );
  assert.equal(
    (
      await request(app)
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .set("X-STSMS-Request", "1")
        .type("form")
        .send({ username: "admin" })
    ).status,
    415,
  );
  const limited = request(
    createApp({ origin, production: false, jwtSecret, sessionHours: 8 }),
  );
  for (let i = 0; i < 10; i++)
    assert.equal((await write(limited, "post", "/auth/login", {})).status, 422);
  assert.equal((await write(limited, "post", "/auth/login", {})).status, 429);
});
test("stored receipts retain their balance after a later backdated payment", async () => {
  const second = await write(admin, "post", "/payments", {
    fee: ids.fee,
    amountMinor: 15000,
    date: "2025-12-31",
    method: "Cash",
    idempotencyKey: randomUUID(),
  });
  assert.equal(second.status, 201);
  const first = (await get(admin, `/payments/${ids.payment}/receipt`)).body
    .data;
  const latest = (await get(admin, `/payments/${second.body.data.id}/receipt`))
    .body.data;
  assert.deepEqual(
    [first.totalMinor, first.paidMinor, first.balanceMinor, first.status],
    [100000, 40000, 60000, "Partially paid"],
  );
  assert.deepEqual(
    [latest.amountMinor, latest.paidMinor, latest.balanceMinor],
    [15000, 55000, 45000],
  );
});
