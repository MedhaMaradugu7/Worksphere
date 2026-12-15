import apiClient from "../../../shared/api/apiClient";

export const tasksApi = {
  listByProject: (projectId) =>
    apiClient.get(`/projects/${projectId}/tasks`).then((r) => r.data),
  create: (projectId, payload) =>
    apiClient.post(`/projects/${projectId}/tasks`, payload).then((r) => r.data),
  update: (id, payload) => apiClient.patch(`/tasks/${id}`, payload).then((r) => r.data),
  remove: (id) => apiClient.delete(`/tasks/${id}`).then((r) => r.data),
};
