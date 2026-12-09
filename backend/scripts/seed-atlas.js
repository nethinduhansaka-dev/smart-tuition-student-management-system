import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import sharp from "sharp";
import { readConfig } from "../src/config/env.js";
import {
  connectDatabase,
  databaseErrorMessage,
} from "../src/config/database.js";
import {
  Fee,
  Payment,
  PaymentSlip,
  Session,
  User,
  models,
} from "../src/models/index.js";
import { signIn } from "../src/modules/auth/service.js";
import { hashPassword, verifyPassword } from "../src/modules/auth/passwords.js";
import { instituteToday } from "../src/utils/dates.js";
import { paymentSlip } from "../src/validators/index.js";
import { buildDemoData, demoAdminId, demoAdminUsername } from "./seed-data.js";

class SeedError extends Error {}
const testRoles = ["admin", "teacher", "student"];
const localData = new URL("../.local-data/", import.meta.url);
const credentialsFile = new URL("atlas-demo-login.json", localData);
const randomPassword = () => randomBytes(24).toString("base64url");
const digest = (value) => createHash("sha256").update(value).digest("hex");

async function seedLogins(accounts, target, alreadySeeded) {
  try {
    const saved = JSON.parse(await readFile(credentialsFile, "utf8"));
    if (
      saved.target !== target ||
      !testRoles.every(
        (role) =>
          typeof saved.accounts?.[role]?.password === "string" &&
          saved.accounts[role].username === accounts[role].username,
      )
    )
      throw new SeedError(
        "The saved Atlas demo credentials belong to a different target or dataset.",
      );
    return saved.accounts;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (alreadySeeded)
    throw new SeedError(
      "Atlas demo records already exist. The original demo credentials are needed to create sessions.",
    );
  const logins = Object.fromEntries(
    testRoles.map((role) => [
      role,
      { username: accounts[role].username, password: randomPassword() },
    ]),
  );
  await mkdir(localData, { recursive: true, mode: 0o700 });
  try {
    await writeFile(
      credentialsFile,
      JSON.stringify({ target, accounts: logins }, null, 2) + "\n",
      {
        flag: "wx",
        mode: 0o600,
      },
    );
  } catch (error) {
    if (error.code === "EEXIST")
      return seedLogins(accounts, target, alreadySeeded);
    throw error;
  }
  return logins;
}

async function makeSlips(fees, payments, studentId) {
  const evidence = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="680" height="260"><rect width="680" height="260" fill="#f2f7f4"/><text x="36" y="110" font-family="sans-serif" font-size="31" fill="#164c31">STSMS demo payment evidence</text><text x="36" y="170" font-family="sans-serif" font-size="24" fill="#702c2d">SYNTHETIC TEST ONLY</text></svg>',
    ),
  )
    .webp()
    .toBuffer();
  const today = instituteToday();
  const outstanding = fees.filter((fee) => fee.amountMinor > fee.paidMinor);
  const selected = [
    ...outstanding.filter((fee) => fee.student === studentId),
    ...outstanding.filter((fee) => fee.student !== studentId),
  ].slice(0, 9);
  const transfers = payments
    .filter((payment) => payment.method === "Bank Transfer")
    .slice(0, 3);
  if (selected.length !== 9 || transfers.length !== 3)
    throw new SeedError(
      "The demo data did not provide suitable fee and payment records for all slip statuses.",
    );

  function create(row, status, values, linkedPayment) {
    const createdAt = linkedPayment?.createdAt || new Date();
    return {
      ...paymentSlip.parse({
        ...values,
        amountMinor: String(values.amountMinor),
        submissionKey: randomUUID(),
      }),
      student: row.student,
      class: row.class,
      status,
      evidence,
      evidenceHash: digest(evidence),
      createdAt,
      updatedAt: createdAt,
      ...(status === "Pending"
        ? {}
        : { reviewedBy: demoAdminId, reviewedAt: createdAt }),
      ...(status === "Rejected"
        ? { reason: "Demo review: example evidence is incomplete." }
        : {}),
      ...(linkedPayment ? { payment: linkedPayment._id } : {}),
    };
  }

  return [
    ...selected.map((fee, i) =>
      create(fee, i < 6 ? "Pending" : "Rejected", {
        fee: fee._id,
        amountMinor: fee.amountMinor - fee.paidMinor,
        date: today,
        reference: `DEMO-ATLAS-SLIP-${i + 1}`,
      }),
    ),
    ...transfers.map((payment) =>
      create(
        payment,
        "Approved",
        {
          fee: payment.fee,
          amountMinor: payment.amountMinor,
          date: payment.date,
          reference: payment.reference,
        },
        payment,
      ),
    ),
  ];
}

async function seed() {
  const config = readConfig();
  if (config.production || config.database.target !== "atlas")
    throw new SeedError(
      "Select Atlas in the development environment before running the Atlas demo seed.",
    );

  const connection = await connectDatabase(config.database, {
    logger: console,
  });
  const { srvHost, hosts, dbName } = connection.getClient().options;
  const target = digest(
    JSON.stringify([srvHost || hosts.map((host) => host.toString()), dbName]),
  );
  const batches = new Map(buildDemoData({}));
  const rows = batches.get(User);
  const admin = rows[0];
  const teacher = rows.find(
    (row) => row.role === "teacher" && row.status === "Active",
  );
  const student = rows.find(
    (row) => row.role === "student" && row.status === "Active",
  );
  const accounts = { admin, teacher, student };
  const existing = await User.findById(demoAdminId);
  if (
    existing &&
    (existing.username !== demoAdminUsername ||
      existing.role !== "admin" ||
      existing.status !== "Active")
  )
    throw new SeedError(
      "The Atlas demo administrator ID is occupied by a different or disabled account.",
    );

  const logins = await seedLogins(accounts, target, Boolean(existing));
  let inserted = false;
  if (!existing) {
    admin.status = "Active";
    for (let offset = 0; offset < rows.length; offset += 4) {
      await Promise.all(
        rows.slice(offset, offset + 4).map(async (row) => {
          const password =
            row === accounts[row.role]
              ? logins[row.role].password
              : randomPassword();
          row.passwordHash = await hashPassword(password);
        }),
      );
    }
    batches.set(
      PaymentSlip,
      await makeSlips(batches.get(Fee), batches.get(Payment), student._id),
    );
    try {
      inserted = await connection.transaction(async (session) => {
        if (await User.exists({ _id: demoAdminId }).session(session))
          return false;
        for (const [model, records] of batches)
          await model.insertMany(records, { session });
        return true;
      });
    } catch (error) {
      if (
        error.code !== 11000 ||
        !(await User.exists({
          _id: demoAdminId,
          username: demoAdminUsername,
          role: "admin",
          status: "Active",
        }))
      )
        throw error;
    }
  }
  const staff = rows.filter(
    (row) => row.role === "teacher" || row.role === "admin",
  );
  if (!inserted) {
    const result = await User.bulkWrite(
      staff.map(({ _id, username, role, profile }) => ({
        updateOne: {
          filter: {
            _id,
            username,
            role,
            "profile.gender": { $in: [null, ""] },
          },
          update: { $set: { "profile.gender": profile.gender } },
        },
      })),
    );
    console.log("Demo staff gender fields filled:", result.modifiedCount);
  }
  const staffWithGender = await User.countDocuments({
    _id: { $in: staff.map((row) => row._id) },
    role: { $in: ["admin", "teacher"] },
    "profile.gender": { $exists: true, $nin: [null, ""] },
  });
  if (staffWithGender !== staff.length)
    throw new SeedError("Some Atlas demo staff profiles are missing gender.");
  console.log("Demo staff profiles with gender:", staffWithGender);

  for (const role of testRoles) {
    const account = await User.findOne({
      _id: accounts[role]._id,
      username: logins[role].username,
      role,
      status: "Active",
    }).select("+passwordHash");
    if (
      !account ||
      !(await verifyPassword(logins[role].password, account.passwordHash))
    )
      throw new SeedError(
        `The saved demo login no longer matches the Atlas ${role} account.`,
      );
    if (
      !(await Session.exists({
        user: account.id,
        expiresAt: { $gt: new Date() },
      }))
    )
      await signIn(logins[role], config.sessionHours);
  }
  const collectionCounts = Object.fromEntries(
    await Promise.all(
      models.map(async (model) => [
        model.collection.name,
        await model.countDocuments({}),
      ]),
    ),
  );
  const empty = Object.keys(collectionCounts).filter(
    (key) => !collectionCounts[key],
  );
  if (empty.length)
    throw new SeedError(
      `Atlas verification found empty collections: ${empty.join(", ")}.`,
    );
  console.log(
    inserted
      ? "Atlas demo records committed."
      : "The Atlas demo dataset already exists.",
  );
  console.table(collectionCounts);
  console.log(
    "Demo credentials saved locally in",
    fileURLToPath(credentialsFile),
  );
}

try {
  await seed();
} catch (error) {
  console.error(
    "Atlas demo seed failed.",
    error instanceof SeedError
      ? error.message
      : error.name === "ZodError"
        ? `Invalid demo fields: ${error.issues.map((issue) => issue.path.join(".")).join(", ")}.`
        : error.code === 11000
          ? "A demo record conflicts with an existing record. The insert transaction was rolled back."
          : databaseErrorMessage(error),
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
