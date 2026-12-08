import test, { after, afterEach, before } from "node:test";
import assert from "node:assert/strict";
import React, { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

const account = {
  id: "admin",
  role: "admin",
  username: "admin",
  profile: { name: "Test Administrator" },
};
const emptySummary = {
  students: 0,
  teachers: 0,
  classes: 0,
  attendance: { recorded: 0, present: 0, absent: 0, late: 0 },
  finance: { assessedMinor: 0, collectedMinor: 0, outstandingMinor: 0 },
};
const record = (i) => ({
  id: String(i),
  role: "student",
  status: "Active",
  username: `student-${i}`,
  profile: { name: `Student ${i}`, email: `student-${i}@example.test` },
});
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status });
const page = (data = [], pages = 0) => json({ data, meta: { pages } });
const defer = () => Promise.withResolvers();
const text = () => document.querySelector("main")?.textContent || "";
const buttons = () => [...document.querySelectorAll("button")];
const namedButton = (label) =>
  buttons().find((button) => button.textContent.trim() === label);
const originalFetch = globalThis.fetch;
const originalFormData = globalThis.FormData;
let vite, dom, root, App, store, session;

before(async () => {
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: "http://localhost:5173",
  });
  for (const key of [
    "window",
    "document",
    "HTMLElement",
    "Event",
    "FormData",
    "localStorage",
  ])
    globalThis[key] = dom.window[key];
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });
  vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
  });
  ({ default: App } = await vite.ssrLoadModule("/src/Router.jsx"));
  store = await vite.ssrLoadModule("/src/data/store.js");
  session = await vite.ssrLoadModule("/src/data/session.js");
});

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  root = null;
  window.dispatchEvent(new Event("stsms-session-expired"));
});

after(async () => {
  await vite?.close();
  dom?.window.close();
  globalThis.fetch = originalFetch;
  globalThis.FormData = originalFormData;
});

function installApi(handle = () => undefined) {
  const calls = [];
  globalThis.fetch = async (value, opts) => {
    const url = new URL(value, window.location.origin);
    const path = url.pathname.replace("/api/v1", "");
    calls.push({ path, opts, url });
    const response = handle(path, opts, url);
    if (response !== undefined) return response;
    if (path === "/auth/me" || path === "/auth/login")
      return json({ data: account });
    if (opts.method !== "GET") return json({ data: {} });
    if (path === "/reports/dashboard") return json({ data: emptySummary });
    return page();
  };
  return calls;
}

async function render(path, { restore = true } = {}) {
  if (restore) await session.restoreSession();
  window.history.replaceState(null, "", path);
  root = createRoot(document.getElementById("root"));
  await act(async () =>
    root.render(
      React.createElement(StrictMode, null, React.createElement(App)),
    ),
  );
}

test("session and simultaneous dashboard requests share the load and hide zero values until data arrives", async () => {
  const me = defer();
  const summary = defer();
  const students = defer();
  const calls = installApi((path, _opts, url) => {
    if (path === "/auth/me") return me.promise;
    if (path === "/reports/dashboard") return summary.promise;
    if (path === "/students") {
      if (url.searchParams.get("page") === "2") return students.promise;
      return page(
        Array.from({ length: 100 }, (_, i) => record(i + 1)),
        2,
      );
    }
  });
  await render("/admin/dashboard", { restore: false });
  assert.match(text(), /Checking your session/);
  assert.equal(calls.filter(({ path }) => path === "/auth/me").length, 1);
  await act(async () => me.resolve(json({ data: account })));
  assert.ok(document.querySelector(".app-header"));
  assert.equal(document.querySelectorAll(".skeleton-value").length, 8);
  assert.equal(document.querySelectorAll("table[aria-busy]").length, 2);
  assert.doesNotMatch(text(), /0\.00|No records to display/);
  await act(async () =>
    document.querySelector('a[href="/admin/manage-teachers"]').click(),
  );
  assert.match(text(), /Manage Teachers/);
  assert.ok(document.querySelector("table[aria-busy=true]"));
  await act(async () =>
    document.querySelector('a[href="/admin/dashboard"]').click(),
  );
  assert.equal(calls.filter(({ path }) => path === "/subjects").length, 1);
  await act(async () =>
    summary.resolve(json({ data: { ...emptySummary, students: 125 } })),
  );
  assert.ok(
    document.querySelector(".skeleton-value"),
    "page 2 is still pending",
  );
  await act(async () =>
    students.resolve(
      page(
        Array.from({ length: 25 }, (_, i) => record(i + 101)),
        2,
      ),
    ),
  );
  assert.equal(document.querySelector(".skeleton-value"), null);
  assert.match(text(), /125/);
  assert.match(text(), /Student 1/);
  assert.match(text(), /Payment Verification Queue/);
  assert.match(text(), /Financial Summary/);
  assert.equal(
    calls.filter(({ path }) => path === "/reports/dashboard").length,
    1,
  );
  assert.deepEqual(
    calls
      .filter(({ path }) => path === "/students")
      .map(({ url }) => url.searchParams.get("page")),
    ["1", "2"],
  );
});

test("table layout is present during a slow load, then backend failure and a successful empty retry settle separately", async () => {
  const first = defer();
  let unavailable = true;
  const calls = installApi((path) => {
    if (path === "/students" && unavailable) return first.promise;
  });
  await render("/admin/manage-students");
  assert.match(text(), /Manage Students/);
  assert.deepEqual(
    [...document.querySelectorAll("thead th")].map((node) => node.textContent),
    ["Username", "Name", "Role", "Email", "Status", "Actions"],
  );
  assert.equal(
    document.querySelectorAll("tbody .table-skeleton-row").length,
    4,
  );
  assert.ok(document.querySelector(".skeleton-button"));
  await act(async () =>
    first.resolve(new Response("Bad Gateway", { status: 502 })),
  );
  assert.match(
    document.querySelector("[role=alert]").textContent,
    /temporarily unavailable/,
  );
  assert.equal(document.querySelector("[aria-busy='true']"), null);
  unavailable = false;
  await act(async () => namedButton("Retry").click());
  assert.match(text(), /No records to display/);
  assert.equal(document.querySelector(".skeleton"), null);
  assert.equal(calls.filter(({ path }) => path === "/students").length, 2);
});

test("form feedback follows the real write, prevents duplicates, and recovers after an API error", async () => {
  let response = defer();
  const calls = installApi((path, opts) => {
    if (path === "/users" && opts.method === "POST") return response.promise;
  });
  await render("/admin/register-student");
  const form = document.querySelector("main form");
  const submit = () =>
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
  await act(async () => {
    submit();
    submit();
  });
  assert.equal(calls.filter(({ opts }) => opts.method === "POST").length, 1);
  assert.ok(form.querySelector("button[aria-busy=true] .loading-spinner"));
  assert.ok(form.querySelector("fieldset").disabled);
  await act(async () =>
    response.resolve(
      json({ error: { message: "Username is already in use." } }, 409),
    ),
  );
  assert.match(text(), /Username is already in use/);
  assert.ok(!form.querySelector("fieldset").disabled);
  response = defer();
  await act(async () => {
    submit();
  });
  await act(async () => response.resolve(json({ data: record(1) }, 201)));
  assert.match(text(), /Student registered/);
  assert.equal(form.querySelector(".loading-spinner"), null);
  assert.equal(calls.filter(({ opts }) => opts.method === "POST").length, 2);
});

test("overlapping writes get one newer refresh and a sign-out aborts a pending batch", async () => {
  const first = defer();
  const second = defer();
  let wave = 0;
  const calls = installApi((path) => {
    if (path === "/reports/dashboard") {
      wave++;
      if (wave === 1) return first.promise;
      if (wave === 2) return second.promise;
    }
  });
  await session.restoreSession();
  const data = store.loadData();
  assert.equal(data, store.loadData());
  const writes = [
    store.mutate("/users/1", "PATCH", {}),
    store.mutate("/users/2", "PATCH", {}),
  ];
  // Wait for both write responses to request the follow-up refresh.
  await act(async () => {});
  first.resolve(json({ data: emptySummary }));
  await act(async () => {});
  assert.equal(wave, 2);
  const signal = calls.filter(({ path }) => path === "/reports/dashboard")[1]
    .opts.signal;
  await session.logout();
  assert.ok(signal.aborted);
  second.resolve(json({ data: emptySummary }));
  await Promise.all([data, ...writes]);
  assert.equal(wave, 2);
});

test("an unavailable receipt has a local retry and does not fetch the records batch", async () => {
  const first = defer();
  let available = false;
  const calls = installApi((path) => {
    if (path !== "/payments/receipt-id/receipt") return;
    if (!available) return first.promise;
    return json({
      data: {
        number: "receipt-id",
        student: { name: "Student One", id: "student-id" },
        amountMinor: 120000,
        date: "2026-11-30",
        method: "Cash",
      },
    });
  });
  await render("/admin/receipt/receipt-id");
  assert.match(text(), /Loading receipt/);
  await act(async () => first.reject(new TypeError("Network unavailable")));
  assert.match(text(), /Cannot reach the server/);
  assert.doesNotMatch(text(), /Loading receipt/);
  available = true;
  await act(async () => namedButton("Retry").click());
  assert.match(text(), /Student One/);
  assert.deepEqual(
    calls.map(({ path }) => path),
    [
      "/auth/me",
      "/payments/receipt-id/receipt",
      "/payments/receipt-id/receipt",
    ],
  );
});

test("document requests share one PDF across preview, download and print", async () => {
  const response = defer();
  const calls = installApi((path) => {
    if (path === "/documents")
      return json({
        data: [
          {
            key: "student-directory",
            title: "Student Directory",
            group: "Administration",
            target: null,
            filters: [],
          },
        ],
      });
    if (path === "/documents/student-directory") return response.promise;
  });
  await render("/admin/documents");
  await act(async () => namedButton("Preview PDF").click());
  assert.ok(document.querySelector("main button[aria-busy=true]"));
  assert.equal(document.querySelector("main iframe"), null);
  await act(async () =>
    response.resolve(
      new Response("%PDF-1.3", {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition":
            'inline; filename="Ziyora_Student_Directory.pdf"',
        },
      }),
    ),
  );
  const frame = document.querySelector("main iframe");
  const download = document.querySelector("main a[download]");
  const print = document.querySelector("main a[target='_blank']");
  assert.equal(frame.title, "Student Directory");
  assert.match(frame.src, /^blob:/);
  assert.equal(download.download, "Ziyora_Student_Directory.pdf");
  assert.equal(download.href, frame.src);
  assert.equal(print.href, frame.src);
  await act(async () => namedButton("Close preview").click());
  assert.equal(document.querySelector("main iframe"), null);
  assert.equal(
    calls.filter(({ path }) => path === "/documents/student-directory").length,
    1,
  );
});

test("students can choose an eligible fee and track slip decisions", async () => {
  const slips = defer();
  const fees = [
    {
      id: "open",
      class: "class-1",
      description: "Available tuition",
      amountMinor: 40000,
      paidMinor: 0,
    },
    {
      id: "waiting",
      class: "class-1",
      description: "Already under review",
      amountMinor: 30000,
      paidMinor: 0,
    },
    {
      id: "settled",
      class: "class-1",
      description: "Fully paid",
      amountMinor: 20000,
      paidMinor: 20000,
    },
  ];
  const calls = installApi((path) => {
    if (path === "/auth/me")
      return json({ data: { ...account, id: "student", role: "student" } });
    if (path === "/fees") return page(fees, 1);
    if (path === "/payment-slips") return slips.promise;
  });
  await render("/student/upload-payment-slip");
  assert.ok(document.querySelector("main form fieldset").disabled);
  await act(async () =>
    slips.resolve(
      page(
        [
          {
            id: "s1",
            fee: "waiting",
            class: "class-1",
            date: "2026-01-01",
            amountMinor: 30000,
            reference: "REF-01",
            status: "Pending",
          },
          {
            id: "s2",
            fee: "settled",
            class: "class-1",
            date: "2026-01-01",
            amountMinor: 20000,
            reference: "REF-02",
            status: "Approved",
            payment: "receipt",
          },
          {
            id: "s3",
            fee: "open",
            class: "class-1",
            date: "2026-01-01",
            amountMinor: 40000,
            reference: "REF-03",
            status: "Rejected",
            reason: "Reference is unreadable.",
          },
        ],
        1,
      ),
    ),
  );
  assert.deepEqual(
    [...document.querySelectorAll("select[name=fee] option")].map(
      (option) => option.value,
    ),
    ["", "open"],
  );
  assert.match(text(), /Reference is unreadable/);
  assert.ok(document.querySelector('a[href="/student/receipt/receipt"]'));
  assert.ok(!document.querySelector("main form fieldset").disabled);
  assert.equal(calls.filter(({ path }) => path === "/payment-slips").length, 1);
});

test("a signed-out scan resumes after staff sign-in and shows the admin payment tab", async () => {
  const id = "1234567890abcdef12345678";
  const calls = installApi((path) => {
    if (path === "/auth/me")
      return json({ error: { message: "Sign in" } }, 401);
    if (path === `/students/${id}/record`)
      return json({
        data: {
          student: {
            id,
            username: "student-123",
            profile: { name: "Scanned Student", email: "student@example.test" },
            status: "Active",
          },
          classes: [],
          attendance: [],
          results: [],
          finance: {
            fees: [],
            payments: [
              {
                id: "receipt",
                class: "class",
                amountMinor: 40000,
                date: "2026-11-30",
                method: "Cash",
              },
            ],
            slips: [],
          },
        },
      });
  });
  await render(`/scan/${id}`, { restore: false });
  assert.match(text(), /Staff Login/);
  assert.equal(calls.filter(({ path }) => path.endsWith("/record")).length, 0);
  const form = document.querySelector("form");
  await act(async () =>
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    ),
  );
  assert.equal(window.location.pathname, `/admin/student-record/${id}`);
  assert.match(text(), /Scanned Student/);
  await act(async () => namedButton("Payments").click());
  assert.match(text(), /Payment history/);
  assert.ok(document.querySelector('a[href="/admin/receipt/receipt"]'));
});

test("a teacher scan shows the scoped record without a payments tab", async () => {
  const id = "1234567890abcdef12345678";
  installApi((path) => {
    if (path === "/auth/me")
      return json({ data: { ...account, role: "teacher" } });
    if (path === `/students/${id}/record`)
      return json({
        data: {
          student: {
            id,
            username: "student-123",
            profile: { name: "Assigned Student", guardian: "Example Guardian" },
            status: "Active",
          },
          classes: [],
          attendance: [],
          results: [],
        },
      });
  });
  await render(`/scan/${id}`);
  assert.equal(window.location.pathname, `/teacher/student-record/${id}`);
  assert.match(text(), /Example Guardian/);
  assert.equal(namedButton("Payments"), undefined);
  assert.equal(namedButton("ID Card"), undefined);
});

const cardStudentId = "1234567890abcdef12345678";
const cardDetails = {
  student: "Card Student",
  registration: "student-card-123",
  grade: "9",
  academicYear: "Academic fixture year",
  institute: { name: "Ziyora Institute", address: "Akuressa, Matara" },
  issued: "2026-12-01",
  scanUrl: `http://localhost:5173/scan/${cardStudentId}`,
  photoUrl: null,
};

test("the student dashboard renders the ID card from live data", async () => {
  const card = defer();
  const cardPath = `/students/${cardStudentId}/id-card`;
  const calls = installApi((path) => {
    if (path === "/auth/me")
      return json({
        data: {
          ...account,
          id: cardStudentId,
          role: "student",
          profile: { name: cardDetails.student },
        },
      });
    if (path === cardPath) return card.promise;
  });
  await render("/student/dashboard");
  assert.match(text(), /Loading student ID card/);
  await act(async () => card.resolve(json({ data: cardDetails })));
  const liveCard = document.querySelector("article.student-id-card");
  assert.ok(
    liveCard.querySelector('image[href="/images/branding/ziyora-icon.png"]'),
  );
  assert.match(liveCard.querySelector("svg desc").textContent, /Ziyora Educational Institute/);
  assert.match(liveCard.textContent, /Akuressa, Matara/);
  assert.match(liveCard.textContent, /student-card-123/);
  assert.match(liveCard.textContent, /Academic fixture year/);
  assert.doesNotMatch(liveCard.textContent, /SAMPLE|STSMS/);
  assert.ok(liveCard.querySelector("svg path")?.getAttribute("d"));
  assert.equal(namedButton("Print ID Card").disabled, true);
  assert.equal(calls.filter(({ path }) => path === cardPath).length, 1);
});

test("admin uploads a card photo and can print after it loads", async (t) => {
  const recordPath = `/students/${cardStudentId}/record`;
  const photoUrl = `/api/v1${recordPath}/photo?v=1`;
  const result = defer();
  const print = t.mock.method(window, "print", () => {});
  const previousImage = globalThis.Image;
  globalThis.Image = class {
    naturalWidth = 300;
    naturalHeight = 300;
    decode() {
      return Promise.resolve();
    }
  };
  t.after(() => {
    globalThis.Image = previousImage;
  });
  const calls = installApi((path) => {
    if (path === recordPath)
      return json({
        data: {
          student: {
            id: cardStudentId,
            username: cardDetails.registration,
            profile: { name: cardDetails.student },
          },
          classes: [],
          attendance: [],
          results: [],
        },
      });
    if (path === `/students/${cardStudentId}/id-card`)
      return json({ data: cardDetails });
    if (path === `${recordPath}/photo`) return result.promise;
  });
  await render(`/admin/student-record/${cardStudentId}?tab=id-card`);
  const input = document.querySelector('input[type="file"]');
  const image = new Blob(["portrait"], { type: "image/png" });
  Object.defineProperty(input, "files", { value: [image] });
  await act(async () =>
    input.dispatchEvent(new Event("change", { bubbles: true })),
  );
  await act(async () => namedButton("Save Photo").click());
  assert.equal(namedButton("Print ID Card").disabled, true);
  assert.equal(
    calls.find(({ path }) => path === `${recordPath}/photo`).opts.body,
    image,
  );
  await act(async () => result.resolve(json({ data: { photoUrl } })));
  const portrait = document.querySelector(".student-id-photo image");
  assert.equal(portrait.getAttribute("href"), photoUrl);
  assert.equal(namedButton("Print ID Card").disabled, true);
  await act(async () => {
    for (const asset of document.querySelectorAll(".student-id-card image"))
      asset.dispatchEvent(new Event("load"));
  });
  assert.equal(namedButton("Print ID Card").disabled, false);
  await act(async () => namedButton("Print ID Card").click());
  assert.equal(print.mock.callCount(), 1);
  assert.ok(document.querySelector(".student-id-print .student-id-card"));
});

test("student rankings load once, show the published position, and refresh", async () => {
  const pending = defer();
  const exam = {
    id: "math-exam",
    class: "class-1",
    name: "Math Assessment",
    date: "2026-11-30",
    maxMarks: 50,
    published: true,
    rankedCount: 4,
    results: [{ student: cardStudentId, mark: 39, rank: 3 }],
  };
  let examinations = pending.promise;
  const calls = installApi((path) => {
    if (path === "/auth/me")
      return json({ data: { ...account, id: cardStudentId, role: "student" } });
    if (path === "/classes") return page([{ id: "class-1", name: "Math" }], 1);
    if (path === "/examinations") return examinations;
  });
  await render("/student/rank");
  const table = () =>
    document.querySelector('table[aria-label="Published examination results"]');
  assert.equal(table().getAttribute("aria-busy"), "true");
  assert.doesNotMatch(text(), /No published results yet/);
  await act(async () => pending.resolve(page([exam], 1)));
  assert.match(table().textContent, /Math Assessment/);
  assert.equal(
    table().querySelector('td[data-label="Rank"]').textContent,
    "3 of 4",
  );
  assert.equal(calls.filter(({ path }) => path === "/examinations").length, 1);
  examinations = page();
  await act(async () => namedButton("Refresh Results").click());
  assert.match(text(), /No published results yet/);
  assert.equal(calls.filter(({ path }) => path === "/examinations").length, 2);
});

test("expired access restores the session and coalesces simultaneous refresh requests", async () => {
  const client = await vite.ssrLoadModule("/src/lib/api.js");
  let active = false;
  const rotation = defer();
  const refreshStarted = defer();
  const expired = () =>
    json({ error: { code: "ACCESS_REFRESH_REQUIRED" } }, 401);
  const calls = installApi((path) => {
    if (path === "/auth/me" && !active) return expired();
    if (path === "/auth/refresh") {
      refreshStarted.resolve();
      return rotation.promise.then(() => {
        active = true;
        return json({ data: account });
      });
    }
    if (["/classes", "/subjects"].includes(path) && !active) return expired();
    if (path === "/auth/password")
      return json(
        {
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Incorrect password.",
          },
        },
        401,
      );
  });
  const restoring = session.restoreSession();
  const first = client.api("/classes");
  const second = client.api("/subjects");
  await refreshStarted.promise;
  rotation.resolve();
  await Promise.all([restoring, first, second]);
  assert.equal(session.currentUser().id, account.id);
  assert.equal(calls.filter(({ path }) => path === "/auth/refresh").length, 1);
  assert.ok(
    calls
      .filter(({ path }) => path === "/auth/refresh")
      .every(
        ({ opts }) =>
          opts.method === "POST" &&
          opts.credentials === "include" &&
          opts.headers["X-STSMS-Request"] === "1",
      ),
  );
  await assert.rejects(
    client.api("/auth/password", { method: "POST", body: {} }),
    (error) => error.code === "INVALID_CREDENTIALS",
  );
  assert.equal(session.currentUser().id, account.id);
});
