import apiClient from "../../../shared/api/apiClient";

export const projectsApi = {
  list: () => apiClient.get("/projects").then((r) => r.data),
  get: (id) => apiClient.get(`/projects/${id}`).then((r) => r.data),
  create: (payload) => apiClient.post("/projects", payload).then((r) => r.data),
  update: (id, payload) => apiClient.patch(`/projects/${id}`, payload).then((r) => r.data),
  remove: (id) => apiClient.delete(`/projects/${id}`).then((r) => r.data),
};
