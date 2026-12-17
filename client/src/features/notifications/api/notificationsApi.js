import apiClient from "../../../shared/api/apiClient";

const toQuery = (params = {}) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  });
  const text = qs.toString();
  return text ? `?${text}` : "";
};

export const notificationsApi = {
  list: (params = {}) => apiClient.get(`/notifications${toQuery(params)}`).then((r) => r.data),
  markRead: (id) => apiClient.patch(`/notifications/${id}/read`, {}).then((r) => r.data),
  markAllRead: () => apiClient.patch("/notifications/read-all", {}).then((r) => r.data),
};

export const notificationQueryKeys = {
  list: (orgId, params = {}) => ["notifications", orgId, params],
  bell: (orgId) => ["notifications", orgId, { bell: true }],
};
