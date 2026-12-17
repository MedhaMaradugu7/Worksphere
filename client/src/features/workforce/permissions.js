// Presentation-only mirrors of the server matrix in
// server/src/utils/permissions.js. Backend permissions remain authoritative.
export const canViewWorkforce = (orgRole) => ["admin", "manager", "member"].includes(orgRole);
export const canAdministerWorkforce = (orgRole) => orgRole === "admin";
export const canManageDepartments = (orgRole) => orgRole === "admin";
export const canAssignReporting = (orgRole) => orgRole === "admin";

export const EMPLOYMENT_TYPES = ["full-time", "part-time", "intern", "contract"];
export const EMPLOYMENT_STATUSES = ["active", "on-leave", "inactive"];

export const employmentStatusLabel = (status) =>
  ({ active: "Active", "on-leave": "On leave", inactive: "Inactive" })[status] || status || "—";

export const employmentTypeLabel = (type) =>
  ({
    "full-time": "Full-time",
    "part-time": "Part-time",
    intern: "Intern",
    contract: "Contract",
  })[type] || type || "—";

export const deriveAvailabilityLabel = (employee) => {
  if (!employee) return "—";
  if (employee.availabilityStatus) return employee.availabilityStatus;
  if (employee.employmentStatus === "inactive") return "Unavailable";
  if (employee.employmentStatus === "on-leave") return "On Leave";
  return "Available";
};

export const formatLeaveDates = (leave) => {
  if (!leave?.startDate) return "—";
  const fmt = (value) =>
    new Date(value).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  const start = fmt(leave.startDate);
  const end = leave.endDate ? fmt(leave.endDate) : start;
  return start === end ? start : `${start} – ${end}`;
};
