import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { readSidebarPreferences, sidebarLimit } from "../src/hooks/useSidebarPreferences.js";

const storage = value => ({ getItem: () => value });

test("sidebar preferences accept only finite numeric widths and boolean collapse", () => {
  assert.deepEqual(readSidebarPreferences(storage('{"width":300,"collapsed":true}')), { width: 300, collapsed: true });
  for (const value of [null, "bad JSON", '"invalid"', '{"width":"300","collapsed":"true"}', '{"width":null}']) {
    assert.deepEqual(readSidebarPreferences(storage(value)), { width: null, collapsed: false });
  }
});

test("old widths clamp to safe limits and narrow viewports retain room for content", () => {
  assert.equal(readSidebarPreferences(storage('{"width":9999}')).width, 380);
  assert.equal(readSidebarPreferences(storage('{"width":-20}')).width, 210);
  assert.equal(sidebarLimit(1920), 380);
  assert.equal(sidebarLimit(1024), 304);
  assert.equal(sidebarLimit(901), 210);
});

test("blocked storage falls back safely", () => {
  assert.deepEqual(readSidebarPreferences({ getItem() { throw new Error("blocked"); } }), { width: null, collapsed: false });
});

const themeScript = readFileSync(new URL("../public/theme-init.js", import.meta.url), "utf8");
function bootTheme(saved, systemDark, blocked = false) {
  const result = { dark: false, style: {} };
  vm.runInNewContext(themeScript, {
    localStorage: { getItem() { if (blocked) throw new Error("blocked"); return saved; } },
    matchMedia: () => ({ matches: systemDark }),
    document: { documentElement: { classList: { toggle(name, enabled) { result[name] = enabled; } }, style: result.style } },
  });
  return result;
}

test("pre-paint theme honors an explicit preference over the OS", () => {
  assert.equal(bootTheme("light", true).dark, false);
  assert.equal(bootTheme("dark", false).dark, true);
  assert.equal(bootTheme("dark", false).style.colorScheme, "dark");
});

test("pre-paint theme uses the OS for missing, invalid, or inaccessible storage", () => {
  for (const saved of [null, "invalid", "", '"dark"']) {
    assert.equal(bootTheme(saved, true).dark, true);
    assert.equal(bootTheme(saved, false).dark, false);
  }
  assert.equal(bootTheme(null, true, true).dark, true);
});
