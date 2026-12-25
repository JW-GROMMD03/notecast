// web/assets/js/api.js
export const API_BASE = "/api";
export const EXTENSION_ID = "oflgnhoaebicbfnfoomfkfjgjldjbglg";
export const CHROME_STORE_URL = "https://chromewebstore.google.com/detail/notecast/oflgnhoaebicbfnfoomfkfjgjldjbglg";

function readCookie(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function csrfHeaders() {
  const token = readCookie("nc_csrf");
  return token ? { "X-CSRF-Token": token } : {};
}

function normalizeApiPath(path) {
  if (!path.startsWith("/")) return `/${path}`;
  if (path === "/api" || path.startsWith("/api/")) return path;
  return `${API_BASE}${path}`;
}

export function cacheUser(user) {
  if (!user) return;
  sessionStorage.setItem(
    "notecast_user",
    JSON.stringify({
      display_name: user.display_name,
      email: user.email,
      plan: user.plan
    })
  );
}

export function cachedUser() {
  try {
    return JSON.parse(sessionStorage.getItem("notecast_user") || "null");
  } catch {
    return null;
  }
}

export function clearCachedUser() {
  sessionStorage.removeItem("notecast_user");
}

export async function apiFetch(path, options = {}) {
  const { rawResponse = false, ...fetchOpts } = options;
  const method = (fetchOpts.method || "GET").toUpperCase();
  const needsCsrf = !["GET", "HEAD"].includes(method);

  const headers = {
    ...(needsCsrf ? csrfHeaders() : {}),
    ...(fetchOpts.headers || {}),
  };

  if (fetchOpts.body && !(fetchOpts.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const resp = await fetch(normalizeApiPath(path), {
    ...fetchOpts,
    credentials: "include",
    headers,
  });

  if (resp.status === 304) {
    return resp;
  }

  if (rawResponse) {
    if (!resp.ok) {
      const body = await resp.json().catch(() => ({}));
      const err = new Error((body && body.detail) || `Request failed (${resp.status})`);
      err.status = resp.status;
      err.data = body;
      throw err;
    }
    return resp;
  }

  const ct = resp.headers.get("content-type") || "";
  const body = ct.includes("application/json") ? await resp.json().catch(() => ({})) : null;

  if (!resp.ok) {
    const err = new Error((body && body.detail) || `Request failed (${resp.status})`);
    err.status = resp.status;
    err.data = body;
    throw err;
  }

  return body ?? resp;
}

export async function authedFetch(path, options = {}) {
  try {
    return await apiFetch(path, options);
  } catch (err) {
    if (err?.status !== 401) throw err;
    try {
      await apiFetch("/auth/refresh", { method: "POST", body: JSON.stringify({}) });
    } catch {
      clearCachedUser();
      window.location.href = "/login";
      throw err;
    }
    return apiFetch(path, options);
  }
}

export async function requireAuth() {
  try {
    const user = await authedFetch("/auth/me");
    cacheUser(user);
    return user;
  } catch {
    clearCachedUser();
    window.location.href = "/login";
    throw new Error("Not authenticated");
  }
}

export async function logout() {
  try {
    await apiFetch("/auth/logout", { method: "POST", body: JSON.stringify({}) });
  } finally {
    clearCachedUser();
  }
}

export function checkExtensionInstalled() {
  return new Promise((resolve) => {
    if (
      typeof window.chrome !== "undefined" &&
      window.chrome.runtime &&
      typeof window.chrome.runtime.sendMessage === "function"
    ) {
      window.chrome.runtime.sendMessage(EXTENSION_ID, { type: "PING" }, (response) => {
        if (window.chrome.runtime.lastError || !response || !response.installed) {
          resolve(false);
        } else {
          resolve(true);
        }
      });
    } else {
      resolve(false);
    }
  });
}