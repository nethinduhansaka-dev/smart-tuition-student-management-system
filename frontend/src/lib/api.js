const base = import.meta.env?.VITE_API_BASE_URL || "/api/v1";
export const apiImageUrl = (path) =>
  path?.startsWith("/api/v1/users/me/profile-image/")
    ? base.replace(/\/$/, "") + path.slice("/api/v1".length)
    : null;
export class ApiError extends Error {
  constructor(message, status, code, fields) {
    super(message);
    Object.assign(this, { status, code, fields });
  }
}
export async function api(path, { method = "GET", body, signal, image } = {}) {
  let response;
  try {
    response = await fetch(base + path, {
      method,
      credentials: "include",
      signal,
      headers: {
        "Content-Type": image ? image.type : "application/json",
        "X-STSMS-Request": "1",
      },
      ...(image
        ? { body: image }
        : body === undefined
          ? {}
          : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError(
      "Cannot reach the server. Check your connection and try again.",
      0,
      "NETWORK",
    );
  }
  const result = await response.json().catch(() => ({
    error: { message: "The server returned an unreadable response." },
  }));
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/login"))
      window.dispatchEvent(new Event("stsms-session-expired"));
    const details = result.error?.fields
      ?.map((f) => `${f.path}: ${f.message}`)
      .join("; ");
    throw new ApiError(
      details || result.error?.message || "Request failed.",
      response.status,
      result.error?.code,
      result.error?.fields,
    );
  }
  return result;
}
export async function allRecords(path, filters = {}) {
  const data = [];
  let page = 1;
  for (;;) {
    const query = new URLSearchParams({ ...filters, page, limit: 100 });
    const result = await api(`${path}?${query}`);
    data.push(...result.data);
    if (page >= result.meta.pages) return data;
    page++;
  }
}
export function minorUnits(input) {
  if (!/^\d+(\.\d{1,2})?$/.test(String(input)))
    throw new Error("Enter an amount with no more than two decimal places.");
  const [whole, fraction = ""] = String(input).split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(amount) || amount <= 0)
    throw new Error("Amount must be greater than zero.");
  return amount;
}
