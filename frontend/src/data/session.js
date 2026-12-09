import { useSyncExternalStore } from "react";
import { api } from "../lib/api.js";
let state = { user: null, loading: true, error: "" };
let restoring;
let version = 0;
const sessionChannel = window.BroadcastChannel
  ? new window.BroadcastChannel("stsms-session")
  : null;
sessionChannel?.addEventListener("message", ({ data }) => {
  if (data === "session-changed")
    window.dispatchEvent(new Event("stsms-session-expired"));
});
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const useSession = () => useSyncExternalStore(subscribe, () => state);
export const currentUser = () => state.user;
export async function saveProfilePhoto(file) {
  return changeProfilePhoto({ method: "POST", image: file });
}
export async function removeProfilePhoto() {
  return changeProfilePhoto({ method: "DELETE" });
}
async function changeProfilePhoto(options) {
  const owner = state.user;
  const result = await api("/users/me/profile-image", options);
  // Never restore an account if it logged out or another login completed during the upload.
  if (state.user !== owner)
    throw new Error(
      "Your session changed. Refresh your profile to see the saved photo.",
    );
  state = { ...state, user: result.data };
  emit();
  return result;
}
export function restoreSession() {
  if (restoring) return restoring;
  if (state.user) return Promise.resolve();
  const startVersion = version;
  restoring = checkSession(startVersion);
  state = { ...state, loading: true, error: "" };
  emit();
  return restoring;
}
async function checkSession(startVersion) {
  try {
    const { data } = await api("/auth/me");
    if (startVersion === version)
      state = { user: data, loading: false, error: "" };
  } catch (e) {
    if (startVersion === version) {
      state = {
        user: null,
        loading: false,
        error: e.status === 401 ? "" : e.message,
      };
    }
  } finally {
    restoring = undefined;
    if (startVersion === version) emit();
  }
}
export async function login(values) {
  const { data } = await api("/auth/login", { method: "POST", body: values });
  version++;
  state = { user: data, loading: false, error: "" };
  window.dispatchEvent(new Event("stsms-clear-data"));
  sessionChannel?.postMessage("session-changed");
  emit();
  return data;
}
export async function logout() {
  await api("/auth/logout", { method: "POST", body: {} });
  version++;
  state = { user: null, loading: false, error: "" };
  emit();
  window.dispatchEvent(new Event("stsms-clear-data"));
  sessionChannel?.postMessage("session-changed");
}
window.addEventListener("stsms-session-expired", () => {
  version++;
  state = { user: null, loading: false, error: "" };
  emit();
  window.dispatchEvent(new Event("stsms-clear-data"));
});
