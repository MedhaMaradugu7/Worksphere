import axios from "axios";

const MUTATING_METHODS = new Set(["post", "put", "patch", "delete"]);

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  withCredentials: true,
  timeout: 15000,
  headers: { "Content-Type": "application/json" },
});

// --- CSRF double-submit ---------------------------------------------------
// The csrf_token cookie is readable by JS; echo it on every mutation.
// Login/register/refresh are exempt server-side, but sending the header
// there is harmless (and impossible before first login anyway).
const readCsrfCookie = () => {
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
};

apiClient.interceptors.request.use((config) => {
  if (MUTATING_METHODS.has((config.method || "get").toLowerCase())) {
    const token = readCsrfCookie();
    if (token) config.headers["X-CSRF-Token"] = token;
  }
  // Active organization hint; the server re-verifies membership always.
  try {
    const orgId = window.localStorage?.getItem("ws:activeOrganizationId");
    if (orgId && orgId !== "null") config.headers["X-Organization-Id"] = orgId;
  } catch {
    // private mode etc. — server falls back to activeOrganizationId
  }
  return config;
});

// --- Single-flight refresh -------------------------------------------------
// Every code path that needs a new access token must use refreshSession().
// In particular, AuthContext must not issue its own POST /auth/refresh:
// a direct refresh lane can race this shared lane, present the same
// pre-rotation cookie twice, and trip server-side reuse detection.
let refreshPromise = null;

const isAuthEndpoint = (url = "") =>
  /\/auth\/(login|register|refresh|logout|me)(\/|$|\?)/.test(url);

export function refreshSession(httpClient = apiClient) {
  if (!refreshPromise) {
    refreshPromise = httpClient
      .post("/auth/refresh", {}, { _skipRefresh: true })
      .then((r) => r.data)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export function resetRefreshSessionForTests() {
  refreshPromise = null;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config || {};
    const status = error.response?.status;
    const message =
      error.response?.data?.message || error.message || "Request failed";
    const code = error.response?.data?.code;
    const data = error.response?.data?.data;

    const canRetry =
      status === 401 &&
      !original._retry &&
      !original._skipRefresh &&
      !isAuthEndpoint(original.url || "");

    if (canRetry) {
      original._retry = true;
      try {
        await refreshSession(apiClient);
        return apiClient(original);
      } catch {
        // Refresh failed (revoked/expired) -> session is gone.
        window.dispatchEvent(new CustomEvent("auth:unauthorized"));
        return Promise.reject({ status: 401, message: "Session expired" });
      }
    }

    if (status === 401 && !isAuthEndpoint(original.url || "")) {
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    }
    return Promise.reject({ status, message, code, data });
  }
);

export default apiClient;
