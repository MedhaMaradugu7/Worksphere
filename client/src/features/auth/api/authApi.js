import apiClient from "../../../shared/api/apiClient";

const apiBaseUrl = () =>
  String(apiClient.defaults.baseURL || import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");

export const authApi = {
  register: (payload) => apiClient.post("/auth/register", payload).then((r) => r.data),
  login: (payload) => apiClient.post("/auth/login", payload).then((r) => r.data),
  logout: () => apiClient.post("/auth/logout").then((r) => r.data),

  // Deliberately no direct refresh() here. Session refresh must go
  // through apiClient.refreshSession(), the single shared lane, or a
  // second lane can race rotation and trigger reuse detection.
  me: () => apiClient.get("/auth/me").then((r) => r.data),

  getProviders: () => apiClient.get("/auth/providers").then((r) => r.data),
  validateEmail: (email) => apiClient.post("/auth/validate-email", { email }).then((r) => r.data),
  checkPasswordBreach: (password) =>
    apiClient.post("/auth/check-password", { password }).then((r) => r.data),

  getGoogleStartUrl: (nextPath = "") => {
    const query = nextPath ? `?next=${encodeURIComponent(nextPath)}` : "";
    return `${apiBaseUrl()}/auth/google/start${query}`;
  },
  startGoogleLink: () => apiClient.post("/auth/google/link/start", {}).then((r) => r.data),
  unlinkGoogle: (payload) => apiClient.post("/auth/google/unlink", payload).then((r) => r.data),

  forgotPassword: (email) =>
    apiClient.post("/auth/forgot-password", { email }).then((r) => r.data),
  resetPassword: (payload) =>
    apiClient.post("/auth/reset-password", payload).then((r) => r.data),
  changePassword: (payload) =>
    apiClient.patch("/auth/change-password", payload).then((r) => r.data),
  setPassword: (payload) =>
    apiClient.post("/auth/set-password", payload).then((r) => r.data),
  requestEmailVerification: () =>
    apiClient.post("/auth/verify-email/request", {}).then((r) => r.data),
  confirmEmailVerification: (token) =>
    apiClient.post("/auth/verify-email/confirm", { token }).then((r) => r.data),
};
