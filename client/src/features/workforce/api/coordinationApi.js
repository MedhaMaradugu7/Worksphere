import apiClient from "../../../shared/api/apiClient";

const toQuery = (params = {}) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  });
  const text = qs.toString();
  return text ? `?${text}` : "";
};

export const LEAVE_TYPES = ["casual", "sick", "earned", "emergency", "other"];

export const leavesApi = {
  submit: (payload) => apiClient.post("/leaves", payload).then((r) => r.data),
  listMine: () => apiClient.get("/leaves/my").then((r) => r.data),
  listReviewable: (params = {}) =>
    apiClient.get(`/leaves/review${toQuery(params)}`).then((r) => r.data),
  review: (id, payload) =>
    apiClient.patch(`/leaves/${id}/review`, payload).then((r) => r.data),
  cancel: (id) => apiClient.patch(`/leaves/${id}/cancel`, {}).then((r) => r.data),
};

export const coordinationApi = {
  getAvailability: (params = {}) =>
    apiClient.get(`/coordination/availability${toQuery(params)}`).then((r) => r.data),
  getWorkload: (params = {}) =>
    apiClient.get(`/coordination/workload${toQuery(params)}`).then((r) => r.data),
  getRecommendations: (params = {}) =>
    apiClient.get(`/coordination/recommendations${toQuery(params)}`).then((r) => r.data),
};

export const leaveQueryKeys = {
  mine: (orgId) => ["leaves-mine", orgId],
  reviewable: (orgId, filters = {}) => ["leaves-reviewable", orgId, filters],
};

export const coordinationQueryKeys = {
  availability: (orgId, params = {}) => ["coordination-availability", orgId, params],
  workload: (orgId, params = {}) => ["coordination-workload", orgId, params],
  recommendations: (orgId, params = {}) => ["coordination-recommendations", orgId, params],
};
