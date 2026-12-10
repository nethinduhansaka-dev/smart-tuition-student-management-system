const base = import.meta.env?.VITE_API_BASE_URL || "/api/v1";
const photoKey =
  "[a-f\\d]{8}-[a-f\\d]{4}-4[a-f\\d]{3}-[89ab][a-f\\d]{3}-[a-f\\d]{12}\\.webp";
const accountPhoto = new RegExp(
  `^/api/v1/users/(?:me|[a-f\\d]{24})/profile-image/${photoKey}$`,
  "i",
);
export const apiImageUrl = (path) =>
  typeof path === "string" &&
  (accountPhoto.test(path) ||
    /^\/api\/v1\/students\/[a-f\d]{24}\/record\/photo(?:\?v=\d+)?$/i.test(path))
    ? base.replace(/\/$/, "") + path.slice("/api/v1".length)
    : null;
export class ApiError extends Error {
  constructor(message, status, code, fields) {
    super(message);
    Object.assign(this, { status, code, fields });
  }
}
const authChange = ["/auth/login", "/auth/logout"];
let authQueue = Promise.resolve();
let activeRefresh;
let refreshVersion = 0;
let authVersion = 0;
let activeAccount;
globalThis.window?.addEventListener("stsms-session-expired", () => {
  authVersion++;
  activeAccount = undefined;
});

function withAuthLock(task) {
  const locks = globalThis.navigator?.locks;
  if (locks) return locks.request("stsms-cookie-session", task);
  const result = authQueue.then(task);
  authQueue = result.catch(() => {});
  return result;
}

function refreshAccess() {
  activeRefresh ??= withAuthLock(async () => {
    // A different tab may have already refreshed while this tab waited.
    if (globalThis.navigator?.locks) {
      try {
        const { data } = await api("/auth/me", { skipRefresh: true });
        activeAccount = data.id;
        refreshVersion++;
        return data;
      } catch (error) {
        if (error.code !== "ACCESS_REFRESH_REQUIRED") throw error;
      }
    }
    const { data } = await api("/auth/refresh", { method: "POST" });
    activeAccount = data.id;
    refreshVersion++;
    return data;
  }).finally(() => {
    activeRefresh = undefined;
  });
  return activeRefresh;
}

export async function api(
  path,
  {
    method = "GET",
    body,
    signal,
    image,
    responseType,
    skipRefresh = false,
  } = {},
) {
  const deadline = AbortSignal.timeout(30_000);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const multipart = body instanceof FormData;
  const responseMime = {
    pdf: "application/pdf",
    document: "application/pdf",
    image: "image/webp",
  }[responseType];
  let response;
  let result;
  const requestVersion = authVersion;
  const originalRefresh = refreshVersion;
  const originalAccount = activeAccount;
  const control = authChange.includes(path) || path === "/auth/refresh";
  const send = () =>
    fetch(base + path, {
      method,
      credentials: "include",
      signal: requestSignal,
      headers: {
        ...(multipart
          ? {}
          : { "Content-Type": image ? image.type : "application/json" }),
        "X-STSMS-Request": "1",
      },
      ...(image
        ? { body: image }
        : body === undefined
          ? {}
          : { body: multipart ? body : JSON.stringify(body) }),
    });
  try {
    if (authChange.includes(path)) {
      response = await withAuthLock(async () => {
        const result = await send();
        if (result.ok) {
          authVersion++;
          activeAccount = undefined;
        }
        return result;
      });
    } else {
      response = await send();
    }
    if (response.status === 401 && !control && !skipRefresh) {
      const detail = await response
        .clone()
        .json()
        .catch(() => null);
      if (
        detail?.error?.code === "ACCESS_REFRESH_REQUIRED" &&
        requestVersion === authVersion
      ) {
        let account = activeAccount;
        try {
          if (originalRefresh === refreshVersion)
            account = (await refreshAccess()).id;
          requestSignal.throwIfAborted();
          if (
            requestVersion === authVersion &&
            (!originalAccount || account === originalAccount)
          )
            response = await send();
          else if (requestVersion === authVersion)
            throw new ApiError(
              "Your session changed. Sign in to continue.",
              401,
              "UNAUTHENTICATED",
            );
        } catch (error) {
          if (
            error.status === 401 &&
            requestVersion === authVersion &&
            path !== "/auth/me"
          )
            window.dispatchEvent(new Event("stsms-session-expired"));
          throw error;
        }
      }
    }
    if (
      response.ok &&
      responseMime &&
      response.headers.get("content-type")?.startsWith(responseMime)
    ) {
      result = await response.blob();
      requestSignal.throwIfAborted();
      if (responseType === "document") {
        const disposition = response.headers.get("content-disposition") || "";
        const filename =
          /(?:^|;\s*)filename="([A-Za-z0-9][A-Za-z0-9_.-]*\.pdf)"/i.exec(
            disposition,
          )?.[1];
        return { pdf: result, filename };
      }
      return result;
    }
    result = await response.json().catch((error) => {
      requestSignal.throwIfAborted();
      if (!(error instanceof SyntaxError)) throw error;
      return null;
    });
    requestSignal.throwIfAborted();
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (deadline.aborted)
      throw new ApiError(
        "The server took too long to respond. Try again.",
        0,
        "TIMEOUT",
      );
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      "Cannot reach the server. Check your connection and try again.",
      0,
      "NETWORK",
    );
  }
  if (!response.ok) {
    if (
      response.status === 401 &&
      !control &&
      !skipRefresh &&
      path !== "/auth/me" &&
      requestVersion === authVersion &&
      ["ACCESS_REFRESH_REQUIRED", "UNAUTHENTICATED"].includes(
        result?.error?.code,
      )
    )
      window.dispatchEvent(new Event("stsms-session-expired"));
    const details = result?.error?.fields
      ?.map((f) => `${f.path}: ${f.message}`)
      .join("; ");
    throw new ApiError(
      details ||
        result?.error?.message ||
        (response.status >= 500
          ? "The server is temporarily unavailable. Try again."
          : "Request failed."),
      response.status,
      result?.error?.code,
      result?.error?.fields,
    );
  }
  if (!result || responseMime)
    throw new ApiError(
      "The server returned an unreadable response.",
      response.status,
      "INVALID_RESPONSE",
    );
  if (
    path === "/auth/login" ||
    (path === "/auth/me" && !skipRefresh && requestVersion === authVersion)
  )
    activeAccount = result.data?.id;
  if (path === "/auth/password") {
    authVersion++;
    activeAccount = undefined;
  }
  return result;
}
export async function allRecords(path, filters = {}, { signal } = {}) {
  const data = [];
  let page = 1;
  for (;;) {
    const query = new URLSearchParams({ ...filters, page, limit: 100 });
    const result = await api(`${path}?${query}`, { signal });
    if (
      !Array.isArray(result.data) ||
      !Number.isSafeInteger(result.meta?.pages) ||
      result.meta.pages < 0
    )
      throw new ApiError(
        "The server returned an invalid records page.",
        200,
        "INVALID_RESPONSE",
      );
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
