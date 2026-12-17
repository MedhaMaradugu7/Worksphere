import apiClient from "../../../shared/api/apiClient";

const toQuery = (params = {}) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  });
  const text = qs.toString();
  return text ? `?${text}` : "";
};

export const auditApi = {
  list: (params = {}) => apiClient.get(`/audit-logs${toQuery(params)}`).then((r) => r.data),
};

export const auditQueryKeys = {
  list: (orgId, params = {}) => ["audit-logs", orgId, params],
};
