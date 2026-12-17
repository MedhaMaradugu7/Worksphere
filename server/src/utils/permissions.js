// Single source of truth for the role -> permission matrix.
// `member` is displayed as "Employee" in the frontend.
//
// Phase 3 extends the matrix for employee/department/reporting management.
// Administration is Admin-only; Managers retain the Phase 2 operational set
// plus read-only workforce/reporting access; Employees retain direct-report
// reads and own-profile organization access. Department-head and
// reporting-manager relationships are data, never authorization grants.
//
// Phases 5-6 add leave/notification/analytics/audit permissions. Everyone
// can request/view their own leave and read their own notifications.
// Leave review: Admin org-wide or a Manager for direct reports only
// (relationship is checked in the service, never self-approved).
// Analytics is granted to all roles but the payload is shaped server-side
// per role (Admin org-wide / Manager scoped / Employee personal-only).
// Audit logs are Admin-only.
const ROLE_PERMISSIONS = {
  admin: [
    "org:view",
    "org:update",
    "org:members:manage",
    "org:invitations:manage",
    "project:create",
    "project:update",
    "project:delete",
    "project:members:manage",
    "task:create",
    "task:update",
    "task:delete",
    "task:assign",
    "task:update-status",
    "employee:create",
    "employee:update",
    "employee:delete",
    "employee:view",
    "department:create",
    "department:update",
    "department:delete",
    "department:view",
    "reporting:assign",
    "reporting:view",
    "leave:view-own",
    "leave:request",
    "leave:review",
    "notification:view",
    "analytics:view",
    "audit:view",
  ],
  manager: [
    "org:view",
    "project:create",
    "project:update",
    "project:delete",
    "project:members:manage",
    "task:create",
    "task:update",
    "task:delete",
    "task:assign",
    "task:update-status",
    "employee:view",
    "department:view",
    "reporting:view",
    "leave:view-own",
    "leave:request",
    "leave:review",
    "notification:view",
    "analytics:view",
  ],
  member: [
    "org:view",
    "task:update-status",
    "employee:view",
    "department:view",
    "reporting:view",
    "leave:view-own",
    "leave:request",
    "notification:view",
    "analytics:view",
  ],
};

// Personal directory returned to callers that only have employee:view.
// Manager/Admin receive the workforce record; Employee callers receive a
// redacted record for other people.
const DIRECTORY_FIELDS = ["_id", "employeeId", "fullName", "designation", "department", "reportingManagerId", "employmentType", "employmentStatus", "skills", "phoneNumber", "joiningDate", "createdAt", "updatedAt"];
const REDACTED_FIELDS = ["_id", "employeeId", "fullName", "designation", "department", "reportingManagerId", "employmentType", "employmentStatus", "skills", "joiningDate"];

const hasPermission = (role, permission) =>
  Boolean(role && ROLE_PERMISSIONS[role]?.includes(permission));

const isOrgRole = (role) => Object.prototype.hasOwnProperty.call(ROLE_PERMISSIONS, role);

const roleLabel = (role) => (role === "member" ? "Employee" : role);

module.exports = {
  ROLE_PERMISSIONS,
  DIRECTORY_FIELDS,
  REDACTED_FIELDS,
  hasPermission,
  isOrgRole,
  roleLabel,
};
