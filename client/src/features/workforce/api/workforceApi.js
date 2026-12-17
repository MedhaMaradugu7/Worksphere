import apiClient from "../../../shared/api/apiClient";

const toQuery = (params = {}) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : "";
};

export const workforceApi = {
  listEmployees: (params) => apiClient.get(`/employees${toQuery(params)}`).then((r) => r.data),
  getEmployee: (id) => apiClient.get(`/employees/${id}`).then((r) => r.data),
  createEmployee: (payload) => apiClient.post("/employees", payload).then((r) => r.data),
  updateEmployee: (id, payload) => apiClient.patch(`/employees/${id}`, payload).then((r) => r.data),
  updateEmploymentStatus: (id, employmentStatus) =>
    apiClient.patch(`/employees/${id}/employment-status`, { employmentStatus }).then((r) => r.data),
  transferEmployee: (id, departmentId) =>
    apiClient.patch(`/employees/${id}/transfer`, { departmentId }).then((r) => r.data),
  assignReportingManager: (id, reportingManagerId) =>
    apiClient.patch(`/employees/${id}/reporting-manager`, { reportingManagerId }).then((r) => r.data),
  getDirectReports: (id) => apiClient.get(`/employees/${id}/direct-reports`).then((r) => r.data),
  listProfileCandidates: () => apiClient.get("/employees/candidates").then((r) => r.data),
  getMyProfile: () => apiClient.get("/employees/me-profile").then((r) => r.data),
  updateMyProfile: (payload) => apiClient.patch("/employees/me-profile", payload).then((r) => r.data),

  listDepartments: (params) => apiClient.get(`/departments${toQuery(params)}`).then((r) => r.data),
  getDepartment: (id) => apiClient.get(`/departments/${id}`).then((r) => r.data),
  createDepartment: (payload) => apiClient.post("/departments", payload).then((r) => r.data),
  updateDepartment: (id, payload) => apiClient.patch(`/departments/${id}`, payload).then((r) => r.data),
  deleteDepartment: (id) => apiClient.delete(`/departments/${id}`).then((r) => r.data),
  assignDepartmentHead: (id, departmentHeadId) =>
    apiClient.patch(`/departments/${id}/head`, { departmentHeadId }).then((r) => r.data),
  listDepartmentMembers: (id) => apiClient.get(`/departments/${id}/members`).then((r) => r.data),

  getMyManager: () => apiClient.get("/reporting/my-manager").then((r) => r.data),
  getStats: () => apiClient.get("/reporting/stats").then((r) => r.data),
};

export const workforceQueryKeys = {
  employees: (orgId, params) => ["workforce-employees", orgId, params],
  employee: (orgId, id) => ["workforce-employee", orgId, id],
  departments: (orgId) => ["workforce-departments", orgId],
  department: (orgId, id) => ["workforce-department", orgId, id],
  myProfile: (orgId) => ["workforce-my-profile", orgId],
  stats: (orgId) => ["workforce-stats", orgId],
};
