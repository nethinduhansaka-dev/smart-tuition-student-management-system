import { useSyncExternalStore } from "react";
import { api, allRecords } from "../lib/api";
import { currentUser } from "./session";
const empty = () => ({
  users: [],
  students: [],
  teachers: [],
  subjects: [],
  classes: [],
  attendance: [],
  fees: [],
  payments: [],
  examinations: [],
  announcements: [],
  summary: null,
});
const blank = empty();
const initial = {
  data: blank,
  userId: null,
  requestUserId: null,
  loading: false,
  error: "",
};
let state = initial;
let active = null;
let sessionVersion = 0;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const useData = () =>
  useSyncExternalStore(subscribe, () =>
    state.userId === currentUser()?.id ? state.data : blank,
  );
export const useDataState = () => useSyncExternalStore(subscribe, () => state);

export function loadData({ afterWrite = false } = {}) {
  const user = currentUser();
  if (!user) return Promise.resolve();
  if (active?.userId === user.id) {
    if (afterWrite) active.refreshRequested = true;
    return active.promise;
  }
  active?.controller?.abort();
  const job = { userId: user.id, refreshRequested: false };
  active = job;
  job.promise = fetchRecords(job, user.role);
  state = {
    ...(state.userId === user.id ? state : initial),
    requestUserId: user.id,
    loading: true,
    error: "",
  };
  emit();
  return job.promise;
}

async function fetchRecords(job, role) {
  const resources = [
    "students",
    "teachers",
    "subjects",
    "classes",
    "attendance",
    "examinations",
    "announcements",
    ...(role === "admin" ? ["users"] : []),
    ...(role !== "teacher" ? ["fees", "payments"] : []),
  ];
  let error = "";
  try {
    do {
      job.refreshRequested = false;
      const controller = new AbortController();
      job.controller = controller;
      const { signal } = controller;
      try {
        const [rows, { data: summary }] = await Promise.all([
          Promise.all(
            resources.map(async (key) => [
              key,
              await allRecords("/" + key, {}, { signal }),
            ]),
          ),
          api("/reports/dashboard", { signal }),
        ]);
        if (active !== job || currentUser()?.id !== job.userId) return;
        if (!summary?.attendance || (role !== "teacher" && !summary.finance))
          throw new Error(
            "The server returned an incomplete dashboard summary.",
          );
        if (!job.refreshRequested) {
          state = {
            ...state,
            data: { ...blank, ...Object.fromEntries(rows), summary },
            userId: job.userId,
          };
        }
      } catch (failure) {
        if (active !== job || currentUser()?.id !== job.userId) return;
        if (!job.refreshRequested) throw failure;
      } finally {
        controller.abort();
      }
      // A write that finished during this read needs one newer snapshot.
    } while (job.refreshRequested);
  } catch (failure) {
    error = failure.message;
    throw failure;
  } finally {
    if (active === job) {
      active = null;
      state = { ...state, loading: false, error };
      emit();
    }
  }
}

export async function mutate(path, method, body) {
  const version = sessionVersion;
  const userId = currentUser()?.id;
  const result = await api(path, { method, body });
  if (version === sessionVersion && userId === currentUser()?.id)
    await loadData({ afterWrite: true }).catch(() => {});
  return result.data;
}
window.addEventListener("stsms-clear-data", () => {
  sessionVersion++;
  active?.controller?.abort();
  active = null;
  state = initial;
  emit();
});
