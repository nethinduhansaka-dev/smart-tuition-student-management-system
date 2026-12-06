import { useSyncExternalStore } from "react";
import { api } from "../lib/api.js";
let state = { user: null, loading: true, error: "" };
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
export async function restoreSession() {
  try {
    const { data } = await api("/auth/me");
    state = { user: data, loading: false, error: "" };
  } catch (e) {
    state = {
      user: null,
      loading: false,
      error: e.status === 401 ? "" : e.message,
    };
  }
  emit();
}
export async function login(values) {
  const { data } = await api("/auth/login", { method: "POST", body: values });
  state = { user: data, loading: false, error: "" };
  emit();
  return data;
}
export async function logout() {
  await api("/auth/logout", { method: "POST", body: {} });
  state = { user: null, loading: false, error: "" };
  emit();
  window.dispatchEvent(new Event("stsms-clear-data"));
}
window.addEventListener("stsms-session-expired", () => {
  state = { user: null, loading: false, error: "" };
  emit();
  window.dispatchEvent(new Event("stsms-clear-data"));
});

