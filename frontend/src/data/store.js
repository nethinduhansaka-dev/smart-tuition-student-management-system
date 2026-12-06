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
let state = { data: empty(), userId: null, loading: false, error: "" };
let generation = 0;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const useData = () => useSyncExternalStore(subscribe, () => state.data);
export const useDataState = () => useSyncExternalStore(subscribe, () => state);
export async function loadData() {
  const user = currentUser();
  if (!user) return;
  const version = ++generation;
  state = { ...state, loading: true, error: "" };
  emit();
  try {
    const resources = [
      "students",
      "teachers",
      "subjects",
      "classes",
      "attendance",
      "examinations",
      "announcements",
      ...(user.role === "admin" ? ["users"] : []),
      ...(user.role !== "teacher" ? ["fees", "payments"] : []),
    ];
    const rows = await Promise.all(
      resources.map(async (key) => [key, await allRecords("/" + key)]),
    );
    const { data: summary } = await api("/reports/dashboard");
    if (version !== generation) return;
    state = {
      data: { ...empty(), ...Object.fromEntries(rows), summary },
      userId: user.id,
      loading: false,
      error: "",
    };
    emit();
  } catch (error) {
    if (version !== generation) return;
    state = { ...state, loading: false, error: error.message };
    emit();
    throw error;
  }
}
export async function mutate(path, method, body) {
  const result = await api(path, { method, body });
  await loadData().catch(() => {});
  return result.data;
}
window.addEventListener("stsms-clear-data", () => {
  generation++;
  state = { data: empty(), userId: null, loading: false, error: "" };
  emit();
});

