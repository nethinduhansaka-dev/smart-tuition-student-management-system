import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { date, classBody, createUser, fee } from "../src/validators/index.js";
import { readConfig } from "../src/config/env.js";
import { instituteToday } from "../src/utils/dates.js";
test("date boundaries use Sri Lanka timezone and real calendar dates", () => {
  assert.equal(instituteToday(new Date("2026-11-19T20:00:00Z")), "2026-11-20");
  assert.equal(date.safeParse("2026-02-29").success, false);
  assert.equal(date.safeParse("2024-02-29").success, true);
});
test("new administrators and teachers must provide gender", () => {
  const account = {
    username: "demo-account",
    password: "Synthetic-test-only-123!",
    profile: {
      name: "Test account",
      email: "demo@example.test",
      phone: "0700000000",
    },
  };
  for (const role of ["admin", "teacher"]) {
    const result = createUser.safeParse({ ...account, role });
    assert.equal(result.success, false);
    assert.deepEqual(result.error.issues[0].path, ["profile", "gender"]);
    assert.equal(
      createUser.safeParse({
        ...account,
        role,
        profile: { ...account.profile, gender: "Female" },
      }).success,
      true,
    );
  }
  assert.equal(
    createUser.safeParse({ ...account, role: "student" }).success,
    true,
  );
});
test("startup rejects missing database and insecure production origins", () => {
  const JWT_SECRET = randomBytes(32).toString("hex");
  assert.throws(() => readConfig({}));
  assert.throws(() => readConfig({ MONGODB_URI: "mongodb://localhost/test" }));
  assert.throws(() =>
    readConfig({
      MONGODB_URI: "mongodb://localhost/test",
      JWT_SECRET: "too-short",
    }),
  );
  assert.throws(() =>
    readConfig({
      MONGODB_URI: "mongodb://localhost/test",
      NODE_ENV: "production",
      FRONTEND_ORIGIN: "http://example.test",
      JWT_SECRET,
    }),
  );
  assert.equal(
    readConfig({
      MONGODB_URI: "mongodb://localhost/test",
      FRONTEND_ORIGIN: "https://example.test",
      NODE_ENV: "production",
      JWT_SECRET,
    }).production,
    true,
  );
});
test("financial and class validators reject unsafe numeric values and impossible schedules", () => {
  const id = "a".repeat(24);
  assert.equal(
    fee.safeParse({
      student: id,
      class: id,
      description: "Fee",
      amountMinor: 0.1,
    }).success,
    false,
  );
  const body = {
    code: "A",
    name: "A",
    subject: id,
    teacher: id,
    capacity: 1,
    room: "A",
    day: "Monday",
    startTime: "25:00",
    endTime: "26:00",
    students: [],
  };
  assert.equal(classBody.safeParse(body).success, false);
  assert.equal(
    classBody.safeParse({
      ...body,
      startTime: "08:00",
      endTime: "09:00",
      students: [id, id],
    }).success,
    false,
  );
});
