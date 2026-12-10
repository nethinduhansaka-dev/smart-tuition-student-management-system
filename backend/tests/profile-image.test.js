import { randomBytes } from "node:crypto";
import { test, before, after, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, mkdir } from "node:fs/promises";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import request from "supertest";
import sharp from "sharp";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { createApp } from "../src/app.js";
import { connectDatabase } from "../src/config/database.js";
import { createAccount } from "../src/modules/people/service.js";
import { Class, Subject, User } from "../src/models/index.js";
import {
  createImageStorage,
  MAX_IMAGE_BYTES,
} from "../src/modules/profile-image/storage.js";
const jwtSecret = randomBytes(32).toString("hex");
const origin = "http://localhost:5173";
const password = "Isolated-photo-test-password-123!";
const parent = fileURLToPath(new URL("../.local-data/", import.meta.url));
let mongo, directory, storage, app, png, jpeg, webp;
const agents = {},
  accounts = {};
const endpoint = "/api/v1/users/me/profile-image";
const mutation = (agent, method, path = endpoint) =>
  agent[method](path).set("Origin", origin).set("X-STSMS-Request", "1");
const upload = (agent, bytes = png, type = "image/png", path = endpoint) =>
  mutation(agent, "post", path).set("Content-Type", type).send(bytes);
const remove = (agent) => mutation(agent, "delete").send({});
before(
  async () => {
    await mkdir(parent, { recursive: true });
    directory = await mkdtemp(join(parent, "profile-test-"));
    storage = createImageStorage(directory);
    mongo = await MongoMemoryReplSet.create({
      binary: { downloadDir: join(parent, "mongodb-binaries") },
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    await connectDatabase(mongo.getUri("profile_images_test"));
    app = createApp({
      origin,
      production: false,
      jwtSecret,
      sessionHours: 8,
      imageStorage: storage,
    });
    for (const role of ["admin", "teacher", "student"]) {
      accounts[role] = await createAccount({
        username: `photo-${role}`,
        password,
        role,
        profile: {
          name: `Photo ${role}`,
          email: `${role}@example.test`,
          phone: "+94710000000",
          gender: role === "teacher" ? "Female" : "Male",
        },
      });
      agents[role] = request.agent(app);
      assert.equal(
        (
          await mutation(agents[role], "post", "/api/v1/auth/login").send({
            username: `photo-${role}`,
            password,
          })
        ).status,
        200,
      );
    }
    const input = sharp({
      create: { width: 800, height: 400, channels: 3, background: "#268c5b" },
    });
    png = await input.clone().png().toBuffer();
    jpeg = await input
      .clone()
      .withExif({ IFD0: { Artist: "Private metadata" } })
      .jpeg()
      .toBuffer();
    webp = await input.clone().webp().toBuffer();
  },
  { timeout: 900000 },
);
after(async () => {
  mock.restoreAll();
  await mongoose.disconnect();
  await mongo?.stop();
  // Only remove the unique test directory created above, never the configured image directory.
  if (directory && dirname(resolve(directory)) === resolve(parent))
    await rm(directory, { recursive: true, force: true });
});

for (const [role, type] of [
  ["admin", "image/jpeg"],
  ["teacher", "image/png"],
  ["student", "image/webp"],
]) {
  test(`${role} can save a real image, retrieve only their own normalized avatar, and retain it after login`, async () => {
    const result = await upload(
      agents[role],
      type === "image/jpeg" ? jpeg : type === "image/png" ? png : webp,
      type,
    );
    assert.equal(result.status, 200);
    assert.equal(result.body.data.id, accounts[role].id);
    assert.equal(result.body.data.profileImage, undefined);
    assert.equal(result.body.data.passwordHash, undefined);
    const url = result.body.data.profileImageUrl;
    assert.match(url, /^\/api\/v1\/users\/me\/profile-image\/[a-f\d-]+\.webp$/);
    const picture = await agents[role].get(url);
    assert.equal(picture.status, 200);
    assert.match(picture.headers["content-type"], /image\/webp/);
    assert.equal(picture.headers["cache-control"], "no-store");
    const meta = await sharp(picture.body).metadata();
    assert.equal(meta.width, 512);
    assert.equal(meta.height, 512);
    assert.equal(meta.exif, undefined);
    const stored = await User.findById(accounts[role].id).lean();
    assert.equal(url.split("/").at(-1), stored.profileImage);
    assert.equal(
      (await agents[role].get("/api/v1/auth/me")).body.data.profileImageUrl,
      url,
    );
    await mutation(agents[role], "post", "/api/v1/auth/logout").send({});
    assert.equal((await agents[role].get(url)).status, 401);
    const login = await mutation(
      agents[role],
      "post",
      "/api/v1/auth/login",
    ).send({ username: `photo-${role}`, password });
    assert.equal(login.body.data.profileImageUrl, url);
    // A fresh app/storage instance proves reads use persistent files, not process memory.
    const fresh = request.agent(
      createApp({
        origin,
        production: false,
        jwtSecret,
        sessionHours: 8,
        profileImageDirectory: directory,
      }),
    );
    await mutation(fresh, "post", "/api/v1/auth/login").send({
      username: `photo-${role}`,
      password,
    });
    assert.equal((await fresh.get(url)).status, 200);
  });
}

test("an administrator can update a student card photo without changing their own profile", async () => {
  const studentId = accounts.student.id;
  const card = `/api/v1/students/${studentId}/id-card`;
  const photo = `/api/v1/students/${studentId}/record/photo`;
  const me = "/api/v1/auth/me";
  const oldPhoto = (await agents.student.get(card)).body.data.photoUrl;
  const adminPhoto = (await agents.admin.get(me)).body.data.profileImageUrl;
  assert.equal((await request(app).get(card)).status, 401);
  assert.equal((await agents.teacher.get(card)).status, 403);
  assert.equal(
    (await upload(agents.teacher, png, "image/png", photo)).status,
    403,
  );
  assert.equal(
    (await upload(agents.student, png, "image/png", photo)).status,
    403,
  );
  assert.equal(
    (
      await upload(
        agents.admin,
        png,
        "image/png",
        photo.replace(studentId, accounts.teacher.id),
      )
    ).status,
    404,
  );
  assert.equal(
    (await agents.admin.post(photo).type("image/png").send(png)).status,
    403,
  );
  assert.equal(
    (await upload(agents.admin, webp, "image/png", photo)).status,
    422,
  );
  const saved = await upload(agents.admin, png, "image/png", photo);
  assert.equal(saved.status, 200);
  assert.match(saved.body.data.photoUrl, new RegExp(`^${photo}\\?v=\\d+$`));
  assert.equal((await agents.admin.get(saved.body.data.photoUrl)).status, 200);
  assert.equal(
    (await agents.student.get(saved.body.data.photoUrl)).status,
    403,
  );
  const adminCard = (await agents.admin.get(card)).body.data;
  const studentCard = (await agents.student.get(card)).body.data;
  assert.equal(adminCard.photoUrl, saved.body.data.photoUrl);
  assert.equal(studentCard.scanUrl, `${origin}/scan/${studentId}`);
  assert.equal(studentCard.student, "Photo student");
  assert.equal(studentCard.institute.name, "Ziyora Educational Institute");
  assert.notEqual(studentCard.photoUrl, oldPhoto);
  assert.equal((await agents.student.get(studentCard.photoUrl)).status, 200);
  assert.equal((await agents.student.get(oldPhoto)).status, 404);
  const pdf = await agents.admin.get(
    `/api/v1/documents/student-id-card?student=${studentId}`,
  );
  assert.equal(pdf.status, 200);
  assert.match(pdf.body.toString("latin1"), /\/Subtype\s*\/Image\b/);
  assert.equal(
    (await agents.admin.get(me)).body.data.profileImageUrl,
    adminPhoto,
  );
  assert.equal(
    (
      await agents.student.get(
        card.replace(studentId, new mongoose.Types.ObjectId().toString()),
      )
    ).status,
    404,
  );
});

test("replacement changes URL, removes old file, and deletion restores the default idempotently", async () => {
  const before = (await agents.student.get("/api/v1/auth/me")).body.data
    .profileImageUrl;
  const replacement = await upload(agents.student);
  const next = replacement.body.data.profileImageUrl;
  assert.notEqual(next, before);
  assert.equal((await agents.student.get(before)).status, 404);
  assert.equal(
    (await readdir(directory)).includes(before.split("/").at(-1)),
    false,
  );
  assert.equal((await remove(agents.student)).body.data.profileImageUrl, null);
  assert.equal((await agents.student.get(next)).status, 404);
  assert.equal(
    (await readdir(directory)).includes(next.split("/").at(-1)),
    false,
  );
  assert.equal((await remove(agents.student)).status, 200);
});

test("upload rejects corrupt, disguised, unsupported, oversized and excessive-dimension images without changing the profile", async () => {
  const previous = (await agents.admin.get("/api/v1/auth/me")).body.data
    .profileImageUrl;
  assert.equal(
    (
      await upload(
        agents.admin,
        Buffer.from("<svg><script>alert(1)</script></svg>"),
      )
    ).status,
    422,
  );
  assert.equal((await upload(agents.admin, png, "image/jpeg")).status, 422);
  assert.equal(
    (
      await upload(
        agents.admin,
        jpeg.subarray(0, Math.floor(jpeg.length / 2)),
        "image/jpeg",
      )
    ).status,
    422,
  );
  assert.equal((await upload(agents.admin, png, "image/gif")).status, 415);
  assert.equal(
    (await upload(agents.admin, Buffer.alloc(MAX_IMAGE_BYTES + 1))).status,
    413,
  );
  const large = await sharp({
    create: { width: 5000, height: 4000, channels: 3, background: "#fff" },
  })
    .png()
    .toBuffer();
  assert.equal((await upload(agents.admin, large)).status, 422);
  assert.equal(
    (await agents.admin.get("/api/v1/auth/me")).body.data.profileImageUrl,
    previous,
  );
});

test("anonymous, cross-account, selector, CSRF and mass-assignment attempts are rejected", async () => {
  assert.equal((await upload(request(app))).status, 401);
  const teacherUrl = (await agents.teacher.get("/api/v1/auth/me")).body.data
    .profileImageUrl;
  assert.equal((await agents.admin.get(teacherUrl)).status, 404);
  assert.equal((await agents.student.get(teacherUrl)).status, 404);
  assert.equal((await request(app).get(teacherUrl)).status, 401);
  assert.equal(
    (
      await upload(
        agents.student,
        png,
        "image/png",
        `${endpoint}?userId=${accounts.teacher.id}`,
      )
    ).status,
    422,
  );
  assert.equal(
    (
      await upload(
        agents.admin,
        png,
        "image/png",
        `/api/v1/users/${accounts.teacher.id}/profile-image`,
      )
    ).status,
    415,
  );
  assert.equal(
    (
      await mutation(agents.student, "delete").send({
        userId: accounts.teacher.id,
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await mutation(
        agents.admin,
        "patch",
        `/api/v1/users/${accounts.teacher.id}`,
      ).send({ profileImage: "../../secret" })
    ).status,
    422,
  );
  assert.equal(
    (
      await agents.student
        .post(endpoint)
        .set("Content-Type", "image/png")
        .send(png)
    ).status,
    403,
  );
  assert.equal(
    (await agents.student.get(endpoint + "/..%5Csecret")).status,
    404,
  );
  assert.equal(
    (await agents.teacher.get("/api/v1/auth/me")).body.data.profileImageUrl,
    teacherUrl,
  );
});

test("storage and database failures retain the current reference and clean uncommitted uploads", async () => {
  const previous = (await agents.admin.get("/api/v1/auth/me")).body.data
    .profileImageUrl;
  const files = await readdir(directory);
  const failedWrite = mock.method(storage, "write", async () => {
    throw new Error("Private storage path");
  });
  let result = await upload(agents.admin);
  assert.equal(result.status, 503);
  assert.equal(JSON.stringify(result.body).includes("Private"), false);
  failedWrite.mock.restore();
  const failedDB = mock.method(User, "findOneAndUpdate", async () => {
    throw new Error("Private database details");
  });
  result = await upload(agents.admin);
  assert.equal(result.status, 503);
  assert.equal(JSON.stringify(result.body).includes("Private"), false);
  failedDB.mock.restore();
  assert.deepEqual(await readdir(directory), files);
  assert.equal(
    (await agents.admin.get("/api/v1/auth/me")).body.data.profileImageUrl,
    previous,
  );
});

test("failed old-file cleanup detaches safely and missing storage has a safe retrieval response", async () => {
  const previous = (await agents.teacher.get("/api/v1/auth/me")).body.data
    .profileImageUrl;
  const failedCleanup = mock.method(storage, "remove", async () => {
    throw new Error("Access denied");
  });
  const result = await remove(agents.teacher);
  assert.equal(result.status, 200);
  assert.equal(result.body.meta.cleanupPending, true);
  assert.equal(result.body.data.profileImageUrl, null);
  failedCleanup.mock.restore();
  assert.equal((await agents.teacher.get(previous)).status, 404);
  await storage.remove(previous.split("/").at(-1));
  const missing = (await upload(agents.teacher)).body.data.profileImageUrl;
  await storage.remove(missing.split("/").at(-1));
  assert.equal((await agents.teacher.get(missing)).status, 404);
  assert.equal((await remove(agents.teacher)).status, 200);
});

test("concurrent replacements leave exactly one accessible referenced file", async () => {
  await remove(agents.student);
  const responses = await Promise.all([
    upload(agents.student),
    upload(agents.student),
  ]);
  assert.ok(responses.every((r) => [200, 409].includes(r.status)));
  assert.ok(responses.some((r) => r.status === 200));
  const user = await User.findById(accounts.student.id);
  assert.ok((await storage.read(user.profileImage)).length > 0);
  const referenced = (await User.find({ profileImage: { $ne: null } }))
    .map((u) => u.profileImage)
    .sort();
  assert.deepEqual((await readdir(directory)).sort(), referenced);
});

test("directory photos use the existing administrator and assigned-student read scopes", async () => {
  const teacherId = accounts.teacher.id;
  const studentId = accounts.student.id;
  assert.equal((await upload(agents.teacher)).status, 200);
  const teacher = (await agents.admin.get(`/api/v1/teachers/${teacherId}`)).body
    .data;
  assert.ok(teacher.profileImageUrl.startsWith(`/api/v1/users/${teacherId}/`));
  assert.equal((await agents.admin.get(teacher.profileImageUrl)).status, 200);
  assert.equal((await agents.student.get(teacher.profileImageUrl)).status, 403);

  assert.equal((await upload(agents.student)).status, 200);
  const subject = await Subject.create({
    code: "PHOTO",
    name: "Photo subject",
  });
  await Class.create({
    code: "PHOTO-1",
    name: "Photo class",
    subject: subject._id,
    teacher: teacherId,
    students: [studentId],
    capacity: 10,
  });
  const roster = (await agents.teacher.get("/api/v1/students")).body.data;
  const student = roster.find(({ id }) => id === studentId);
  assert.equal(student.defaultAvatar, "student-male.webp");
  assert.equal(student.profile.gender, undefined);
  assert.equal((await agents.teacher.get(student.profileImageUrl)).status, 200);
  const teachers = (await agents.student.get("/api/v1/teachers")).body.data;
  assert.equal(teachers[0].defaultAvatar, "teacher-female.webp");
  assert.equal(teachers[0].profileImageUrl, undefined);
});

test("a photo above the former 2 MiB limit persists across app instances using the same storage", async () => {
  const input = await sharp({
    create: { width: 1024, height: 1024, channels: 3, background: "#268c5b" },
  })
    .png({ compressionLevel: 0, adaptiveFiltering: false })
    .toBuffer();
  assert.ok(input.length > 2 * 1024 * 1024 && input.length < MAX_IMAGE_BYTES);
  const saved = await upload(agents.student, input);
  assert.equal(saved.status, 200);
  const restarted = request.agent(
    createApp({
      origin,
      production: false,
      jwtSecret,
      sessionHours: 8,
      profileImageDirectory: directory,
    }),
  );
  assert.equal(
    (
      await mutation(restarted, "post", "/api/v1/auth/login").send({
        username: "photo-student",
        password,
      })
    ).status,
    200,
  );
  const photo = await restarted.get(saved.body.data.profileImageUrl);
  assert.equal(photo.status, 200);
  assert.equal((await sharp(photo.body).metadata()).width, 512);
});

test("reset leaves bundled avatars outside upload storage and restores the ID-card portrait", async () => {
  await assert.rejects(storage.remove("student-male.webp"), {
    code: "IMAGE_NOT_FOUND",
  });
  const reset = await remove(agents.student);
  assert.equal(reset.status, 200);
  assert.equal(reset.body.data.profileImageUrl, null);
  const card = await agents.student.get(
    `/api/v1/students/${accounts.student.id}/id-card`,
  );
  assert.equal(card.body.data.defaultAvatar, "student-male.webp");
  assert.equal(card.body.data.photoUrl, null);
  const pdf = await agents.student.get(
    `/api/v1/documents/student-id-card?student=${accounts.student.id}`,
  );
  assert.equal(pdf.status, 200);
  assert.match(pdf.body.toString("latin1"), /\/Subtype\s*\/Image\b/);
});
