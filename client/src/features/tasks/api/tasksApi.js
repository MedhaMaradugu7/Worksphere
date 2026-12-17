import apiClient from "../../../shared/api/apiClient";

const buildQuery = (params = {}) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") qs.set(key, value);
  });
  const text = qs.toString();
  return text ? `?${text}` : "";
};

export const TASK_STATUSES = ["todo", "in-progress", "in-review", "blocked", "done"];
export const TASK_PRIORITIES = ["low", "medium", "high", "critical"];
export const PROJECT_STATUSES = ["planning", "active", "on-hold", "completed", "archived", "cancelled"];
export const PROJECT_PRIORITIES = ["low", "medium", "high", "critical"];

export const tasksApi = {
  listByProject: (projectId) =>
    apiClient.get(`/projects/${projectId}/tasks`).then((r) => r.data),
  create: (projectId, payload) =>
    apiClient.post(`/projects/${projectId}/tasks`, payload).then((r) => r.data),
  update: (id, payload) => apiClient.patch(`/tasks/${id}`, payload).then((r) => r.data),
  remove: (id) => apiClient.delete(`/tasks/${id}`).then((r) => r.data),
  // Phase 4: tasks assigned to the logged-in user.
  listMine: (params = {}) => apiClient.get(`/tasks/my${buildQuery(params)}`).then((r) => r.data),
  // Phase 4: comments.
  addComment: (taskId, body) => apiClient.post(`/tasks/${taskId}/comments`, { body }).then((r) => r.data),
};

export const taskQueryKeys = {
  projectTasks: (orgId, projectId) => ["tasks", orgId, projectId],
  myTasks: (orgId, filters = {}) => ["my-tasks", orgId, filters],
};
