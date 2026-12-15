import axios from "axios";

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  withCredentials: true,
  timeout: 10000,
  headers: { "Content-Type": "application/json" },
});

// Normalise errors to { status, message } for consistent UI handling.
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const message =
      error.response?.data?.message || error.message || "Request failed";
    if (status === 401) {
      // Let AuthContext/query layer react; avoid hard redirects here.
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    }
    return Promise.reject({ status, message });
  }
);

export default apiClient;
