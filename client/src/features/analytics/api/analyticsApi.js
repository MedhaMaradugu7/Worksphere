import apiClient from "../../../shared/api/apiClient";

export const analyticsApi = {
  get: () => apiClient.get("/analytics").then((r) => r.data),
};

export const analyticsQueryKeys = {
  summary: (orgId) => ["analytics", orgId],
};
