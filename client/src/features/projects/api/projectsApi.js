import apiClient from "../../../shared/api/apiClient";

const buildQuery = (params = {}) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") qs.set(key, value);
  });
  const text = qs.toString();
  return text ? `?${text}` : "";
};

export const projectsApi = {
  // Phase 4: search/status/priority/owner filters (server-scoped).
  list: (params = {}) => apiClient.get(`/projects${buildQuery(params)}`).then((r) => r.data),
  get: (id) => apiClient.get(`/projects/${id}`).then((r) => r.data),
  create: (payload) => apiClient.post("/projects", payload).then((r) => r.data),
  update: (id, payload) => apiClient.patch(`/projects/${id}`, payload).then((r) => r.data),
  remove: (id) => apiClient.delete(`/projects/${id}`).then((r) => r.data),
};

export const projectQueryKeys = {
  projects: (orgId, filters = {}) => ["projects", orgId, filters],
  project: (orgId, id) => ["project", orgId, id],
  projectTasks: (orgId, projectId) => ["tasks", orgId, projectId],
};
