import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import {
  MAX_PROFILE_IMAGE_BYTES,
  validateProfileImage,
} from "../src/lib/profileImage.js";
import { readFile } from "node:fs/promises";
let server,
  dom,
  root,
  session,
  Profile,
  Avatar,
  MemoryRouter,
  Routes,
  Route,
  Layout;
let account, savedPhoto, calls, created, revoked;
const oldFetch = globalThis.fetch;
const originalCreate = URL.createObjectURL,
  originalRevoke = URL.revokeObjectURL;
before(async () => {
  dom = new JSDOM(
    '<!doctype html><html><body><div id="root"></div></body></html>',
    { url: "http://localhost:5173" },
  );
  for (const key of [
    "window",
    "document",
    "HTMLElement",
    "Event",
    "MouseEvent",
    "localStorage",
  ])
    globalThis[key] = dom.window[key];
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  HTMLElement.prototype.scrollTo = () => {};
  dom.window.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  dom.window.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  globalThis.Image = class {
    naturalWidth = 800;
    naturalHeight = 400;
    decode() {
      return Promise.resolve();
    }
  };
  URL.createObjectURL = () => `blob:preview-${++created}`;
  URL.revokeObjectURL = (url) => revoked.push(url);
  server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
  });
  session = await server.ssrLoadModule("/src/data/session.js");
  ({ Profile } = await server.ssrLoadModule("/src/components/Records.jsx"));
  ({ Avatar } = await server.ssrLoadModule("/src/components/ui.jsx"));
  ({ default: Layout } = await server.ssrLoadModule(
    "/src/components/Layout.jsx",
  ));
  ({ MemoryRouter, Routes, Route } = await import("react-router-dom"));
  root = createRoot(document.getElementById("root"));
});
after(async () => {
  await act(async () => root?.unmount());
  await server?.close();
  dom?.window.close();
  globalThis.fetch = oldFetch;
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
});
function installApi(role, existingPhoto = null) {
  account = {
    id: role,
    username: `photo-${role}`,
    role,
    profile: { name: "Photo Person", gender: "Male" },
    profileImageUrl: existingPhoto,
  };
  savedPhoto = existingPhoto;
  calls = [];
  created = 0;
  revoked = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    if (url.endsWith("/profile-image")) {
      savedPhoto =
        options.method === "DELETE"
          ? null
          : `/api/v1/users/me/profile-image/00000000-0000-4000-8000-00000000000${created}.webp`;
      account = { ...account, profileImageUrl: savedPhoto };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: url.endsWith("/logout") ? {} : { ...account },
        meta: { cleanupPending: false },
      }),
    };
  };
}
async function renderProfile(role, existingPhoto) {
  installApi(role, existingPhoto);
  await act(async () => {
    await session.login({ username: account.username, password: "test-only" });
    root.render(
      React.createElement(
        MemoryRouter,
        { key: role, initialEntries: [`/${role}/profile`] },
        React.createElement(
          Routes,
          null,
          React.createElement(
            Route,
            { path: "/:role", element: React.createElement(Layout) },
            React.createElement(Route, {
              path: "profile",
              element: React.createElement(Profile),
            }),
          ),
        ),
      ),
    );
  });
}
const button = (text) =>
  [...document.querySelectorAll("button")].find(
    (node) => node.textContent.trim() === text,
  );
async function click(text) {
  assert.ok(button(text), `Button ${text} exists`);
  await act(async () => button(text).click());
}
async function select(file) {
  const input = document.querySelector("input[type=file]");
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  await act(async () =>
    input.dispatchEvent(new Event("change", { bubbles: true })),
  );
}
const good = () =>
  new File(["image contents"], "photo.png", { type: "image/png" });

test("client file validation rejects unsupported, empty and oversized files", () => {
  assert.match(
    validateProfileImage({ type: "image/svg+xml", size: 100 }),
    /JPEG/,
  );
  assert.match(validateProfileImage({ type: "image/png", size: 0 }), /empty/);
  assert.match(
    validateProfileImage({ type: "image/jpeg", size: MAX_PROFILE_IMAGE_BYTES + 1 }),
    /5 MB/,
  );
  for (const type of ["image/jpeg", "image/png", "image/webp"])
    assert.equal(validateProfileImage({ type, size: MAX_PROFILE_IMAGE_BYTES }), "");
});

const defaults = "/images/avatars/";
const neutral = defaults + "default-avatar.webp";
const ownedImage = (suffix) =>
  `/api/v1/users/me/profile-image/00000000-0000-4000-8000-00000000000${suffix}.webp`;
const avatar = () => document.querySelector(".avatar img");
const imageSources = () =>
  [...document.querySelectorAll(".avatar img")].map((image) =>
    image.getAttribute("src"),
  );

for (const role of ["admin", "teacher", "student"])
  for (const gender of ["male", "female"])
    test(`${role} with gender ${gender} uses the supplied packaged avatar`, async () => {
      const name = `${role}-${gender}.webp`;
      const asset = await readFile(new URL(`../public/images/avatars/${name}`, import.meta.url));
      assert.equal(asset.subarray(8, 12).toString(), "WEBP");
      await act(async () =>
        root.render(
          React.createElement(Avatar, {
            user: { role, profile: { name: "Photo Person", gender: ` ${gender.toUpperCase()} ` } },
            size: 40,
            shape: "square",
            loading: "lazy",
          }),
        ),
      );
      assert.equal(avatar().getAttribute("src"), defaults + name);
      assert.equal(avatar().getAttribute("alt"), "Photo Person profile avatar");
      assert.equal(avatar().getAttribute("loading"), "lazy");
      assert.equal(avatar().parentElement.style.width, "40px");
      assert.ok(avatar().parentElement.classList.contains("avatar-square"));
    });

for (const role of ["admin", "teacher", "student"])
  test(`${role}: preview/cancel, save, replace and removal synchronize profile/header/sidebar`, async () => {
    await renderProfile(role);
    const defaultPath = defaults + role + "-male.webp";
    assert.ok(imageSources().length >= 3);
    assert.ok(imageSources().every((source) => source === defaultPath));
    await select(good());
    assert.equal(
      document.querySelectorAll('.avatar img[src^="blob:"]').length,
      1,
    );
    assert.equal(
      calls.filter((c) => c.url.endsWith("/profile-image")).length,
      0,
    );
    await click("Cancel");
    assert.ok(imageSources().every((source) => source === defaultPath));
    assert.ok(revoked.includes("blob:preview-1"));
    await select(good());
    await click("Save Photo");
    const images = [...document.querySelectorAll(".avatar img")];
    assert.ok(images.length >= 3);
    assert.ok(
      images.every((image) => image.getAttribute("src") === savedPhoto),
    );
    assert.match(document.body.textContent, /Profile photo saved/);
    assert.ok(
      calls.find((c) => c.url.endsWith("/profile-image")).body instanceof File,
    );
    const before = savedPhoto;
    await select(good());
    await click("Save Photo");
    assert.notEqual(savedPhoto, before);
    await act(async () => session.restoreSession());
    assert.ok(
      [...document.querySelectorAll(".avatar img")].every(
        (image) => image.getAttribute("src") === savedPhoto,
      ),
    );
    await click("Reset to Default");
    await click("Keep Photo");
    assert.equal(calls.filter((c) => c.method === "DELETE").length, 0);
    assert.ok(imageSources().every((source) => source === savedPhoto));
    await click("Reset to Default");
    await click("Reset Photo");
    assert.ok(imageSources().every((source) => source === defaultPath));
    assert.match(document.body.textContent, /default avatar has been restored/);
  });
test("upload errors retain the saved avatar and preview without a false success", async () => {
  await renderProfile("student");
  await select(good());
  await click("Save Photo");
  const saved = savedPhoto;
  await select(good());
  const fetchBefore = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new TypeError("Network interrupted");
  };
  await click("Save Photo");
  assert.match(document.body.textContent, /Cannot reach the server/);
  assert.doesNotMatch(document.body.textContent, /Profile photo saved/);
  assert.equal(session.currentUser().profileImageUrl, saved);
  assert.ok(
    document
      .querySelector(".profile-photo img")
      .getAttribute("src")
      .startsWith("blob:"),
  );
  globalThis.fetch = fetchBefore;
});
test("a broken photo falls back once per source and a new saved URL can load", async () => {
  const user = { role: "teacher", profile: { name: "Photo Person", gender: "Female" } };
  async function renderPhoto(profileImageUrl) {
    await act(async () =>
      root.render(React.createElement(Avatar, { user: { ...user, profileImageUrl } })),
    );
  }
  await renderPhoto(ownedImage(7));
  const failures = [ownedImage(7), defaults + "teacher-female.webp", neutral];
  for (const source of failures) {
    assert.equal(avatar().getAttribute("src"), source);
    await act(async () => avatar().dispatchEvent(new Event("error")));
  }
  assert.equal(avatar(), null);
  assert.match(document.body.textContent, /PP/);
  await renderPhoto(ownedImage(8));
  assert.equal(avatar().getAttribute("src"), ownedImage(8));
});
test("missing gender, an invalid photo and server-projected defaults resolve locally", async () => {
  const user = { role: "student", profile: { name: "Photo Person" } };
  async function show(values) {
    await act(async () =>
      root.render(React.createElement(Avatar, { user: { ...user, ...values } })),
    );
  }
  await show({ profileImageUrl: "https://example.test/photo.webp" });
  assert.equal(avatar().getAttribute("src"), neutral);
  await show({ profileImageUrl: {}, defaultAvatar: "../admin-female.webp" });
  assert.equal(avatar().getAttribute("src"), neutral);
  await show({ defaultAvatar: "student-female.webp" });
  assert.equal(avatar().getAttribute("src"), defaults + "student-female.webp");
});
test("a previously saved custom image is preserved on first render and cancel", async () => {
  await renderProfile("student", ownedImage(9));
  assert.ok(imageSources().every((source) => source === ownedImage(9)));
  await select(good());
  await click("Cancel");
  assert.ok(imageSources().every((source) => source === ownedImage(9)));
  assert.equal(calls.filter((c) => c.url.endsWith("/profile-image")).length, 0);
});
test("completed upload cannot restore a logged-out session", async () => {
  await renderProfile("admin");
  await act(async () => root.render(null));
  let finish;
  const fetchBefore = globalThis.fetch;
  globalThis.fetch = (url, options) =>
    url.endsWith("/profile-image")
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : fetchBefore(url, options);
  const pending = session.saveProfilePhoto(good());
  await act(async () => session.logout());
  finish({ ok: true, status: 200, json: async () => ({ data: account }) });
  await assert.rejects(pending, /session changed/);
  assert.equal(session.currentUser(), null);
  globalThis.fetch = fetchBefore;
});
