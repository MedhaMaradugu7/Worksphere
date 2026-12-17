import apiClient from "../../../shared/api/apiClient";

export const organizationsApi = {
  list: () => apiClient.get("/organizations").then((r) => r.data),
  create: (payload) => apiClient.post("/organizations", payload).then((r) => r.data),
  get: (orgId) => apiClient.get(`/organizations/${orgId}`).then((r) => r.data),
  update: (orgId, payload) =>
    apiClient.patch(`/organizations/${orgId}`, payload).then((r) => r.data),
  switch: (organizationId) =>
    apiClient.post("/organizations/switch", { organizationId }).then((r) => r.data),

  listMembers: (orgId) =>
    apiClient.get(`/organizations/${orgId}/members`).then((r) => r.data),
  updateMemberRole: (orgId, userId, role) =>
    apiClient.patch(`/organizations/${orgId}/members/${userId}`, { role }).then((r) => r.data),
  removeMember: (orgId, userId) =>
    apiClient.delete(`/organizations/${orgId}/members/${userId}`).then((r) => r.data),

  listInvitations: (orgId) =>
    apiClient.get(`/organizations/${orgId}/invitations`).then((r) => r.data),
  createInvitation: (orgId, payload) =>
    apiClient.post(`/organizations/${orgId}/invitations`, payload).then((r) => r.data),
  revokeInvitation: (orgId, invitationId) =>
    apiClient.delete(`/organizations/${orgId}/invitations/${invitationId}`).then((r) => r.data),

  previewInvitation: (token) =>
    apiClient.get(`/invitations/${encodeURIComponent(token)}/preview`).then((r) => r.data),
  acceptInvitation: (token) =>
    apiClient.post("/invitations/accept", { token }).then((r) => r.data),
};
