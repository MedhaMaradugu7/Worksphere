const Employee = require("../models/Employee");
const Department = require("../models/Department");
const User = require("../models/User");
const OrganizationMembership = require("../models/OrganizationMembership");
const { DIRECTORY_FIELDS, hasPermission } = require("../utils/permissions");
const auditService = require("./auditService");
const leaveService = require("./leaveService");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

async function assertActiveMembership(organizationId, userId) {
  const membership = await OrganizationMembership.findActive(userId, organizationId);
  if (!membership) {
    throw createError(400, "The selected user is not an active member of this organization");
  }
  return membership;
}

async function findEmployeeInOrg(organizationId, employeeId) {
  return Employee.findOne({ _id: employeeId, organization: organizationId });
}

async function findDepartmentInOrg(organizationId, departmentId) {
  return Department.findOne({ _id: departmentId, organization: organizationId });
}

async function validateDepartmentReference(organizationId, departmentId) {
  if (!departmentId) return null;
  const department = await findDepartmentInOrg(organizationId, departmentId);
  if (!department) throw createError(400, "Department does not belong to this organization");
  return department;
}

async function getDirectReports(organizationId, employeeId) {
  return Employee.find({
    organization: organizationId,
    reportingManagerId: employeeId,
  }).sort({ fullName: 1, createdAt: 1 });
}

/**
 * Validates a prospective reporting manager. Equal IDs are self-reporting;
 * walking upward from the proposed manager detects direct/indirect cycles.
 * The proposed manager must be in the same organization and active.
 */
async function validateReportingManager(organizationId, employeeId, reportingManagerId, { allowClear = false } = {}) {
  if (!reportingManagerId) {
    if (allowClear) return null;
    throw createError(400, "Reporting manager is required");
  }
  if (sameId(employeeId, reportingManagerId)) {
    throw createError(400, "An employee cannot report to themselves");
  }

  const manager = await findEmployeeInOrg(organizationId, reportingManagerId);
  if (!manager) throw createError(400, "Reporting manager does not belong to this organization");
  if (manager.employmentStatus !== "active") {
    throw createError(400, "Reporting manager must be an active employee");
  }

  const visited = new Set([String(employeeId)]);
  let current = manager;
  while (current?.reportingManagerId) {
    const currentManagerId = String(current.reportingManagerId);
    if (visited.has(currentManagerId)) {
      throw createError(400, "Reporting relationship would create a circular hierarchy");
    }
    visited.add(currentManagerId);
    // eslint-disable-next-line no-await-in-loop
    current = await findEmployeeInOrg(organizationId, current.reportingManagerId);
    if (!current) break;
  }

  return manager;
}

async function validateDepartmentHead(organizationId, departmentId, departmentHeadId) {
  if (!departmentHeadId) return null;
  const head = await findEmployeeInOrg(organizationId, departmentHeadId);
  if (!head) throw createError(400, "Department head does not belong to this organization");
  if (head.employmentStatus !== "active") {
    throw createError(400, "Department head must be an active employee");
  }
  if (!sameId(head.department, departmentId)) {
    throw createError(400, "Department head must belong to this department");
  }
  return head;
}

/**
 * Employee-role members may see directory fields for others, but phone
 * numbers and profile information are private. Their own full record is
 * returned by the dedicated /me-profile endpoints.
 */
function redactEmployeeForViewer(employee, viewerMembership, currentUserId) {
  const plain = typeof employee.toObject === "function" ? employee.toObject() : { ...employee };
  const userId = plain.user?._id ?? plain.user;
  const isSelf = sameId(userId, currentUserId);
  const canSeeFull = hasPermission(viewerMembership?.role, "employee:update") || isSelf;
  if (canSeeFull) return plain;

  return Object.fromEntries(DIRECTORY_FIELDS.filter((field) => field !== "phoneNumber" && field !== "profileInfo").map((field) => [field, plain[field] ?? (field === "skills" ? [] : null)]));
}

const EMPLOYEE_POPULATE = [
  { path: "user", select: "name email" },
  { path: "department", select: "name description departmentHead" },
  { path: "reportingManagerId", select: "fullName employeeId designation employmentStatus department" },
];

async function populateEmployee(employee) {
  if (!employee) return null;
  return employee.populate(EMPLOYEE_POPULATE);
}

/**
 * Redacts private directory fields and attaches date-aware availability
 * in a single batched query (plus manager profile lookup if viewer is a manager).
 * Upcoming/current approved leave dates are exposed only to:
 * - organization admins
 * - the employee viewing their own record
 * - managers viewing their direct reports
 */
async function presentEmployees(req, employees) {
  const isArray = Array.isArray(employees);
  const list = (isArray ? employees : [employees]).filter(Boolean);
  if (list.length === 0) return isArray ? [] : null;

  const role = req.membership?.role;
  const isAdmin = role === "admin";
  const isManager = role === "manager";

  const [availabilityMap, viewerEmployee] = await Promise.all([
    leaveService.getEmployeeAvailabilityMap(req.organization._id, list),
    isManager
      ? Employee.findOne({ organization: req.organization._id, user: req.user._id })
          .select("_id")
          .lean()
      : Promise.resolve(null),
  ]);

  const viewerEmployeeId = viewerEmployee?._id ? String(viewerEmployee._id) : null;

  const presented = list.map((emp) => {
    const plain = redactEmployeeForViewer(emp, req.membership, req.user._id);
    const empUserId = emp.user?._id ?? emp.user;
    const isSelf = sameId(empUserId, req.user._id);
    const empManagerId = emp.reportingManagerId?._id ?? emp.reportingManagerId;
    const isDirectReport = Boolean(isManager && viewerEmployeeId && empManagerId && String(empManagerId) === viewerEmployeeId);
    const canViewLeaveDetails = isAdmin || isSelf || isDirectReport;

    const avail = availabilityMap.get(String(emp._id)) || {
      availabilityStatus: leaveService.deriveAvailabilityStatus(emp.employmentStatus, []),
      available: emp.employmentStatus === "active",
      currentLeave: null,
      upcomingLeave: [],
    };

    const result = {
      ...plain,
      availabilityStatus: avail.availabilityStatus,
      available: avail.available,
    };

    if (canViewLeaveDetails) {
      result.canViewLeaveDetails = true;
      result.currentLeave = avail.currentLeave;
      result.upcomingLeave = avail.upcomingLeave;
    }

    return result;
  });

  return isArray ? presented : presented[0];
}

async function createEmployee(req, data) {
  const organizationId = req.organization._id;
  await assertActiveMembership(organizationId, data.userId);

  const [existingUserProfile, existingEmployeeId, user] = await Promise.all([
    Employee.findOne({ organization: organizationId, user: data.userId }),
    Employee.findOne({ organization: organizationId, employeeId: data.employeeId }),
    User.findById(data.userId).select("name email"),
  ]);
  if (!user) throw createError(400, "Selected user does not exist");
  if (existingUserProfile) throw createError(409, "An employee profile already exists for this user in this organization");
  if (existingEmployeeId) throw createError(409, "Employee ID already exists in this organization");

  const department = await validateDepartmentReference(organizationId, data.departmentId);
  let manager = null;
  if (data.reportingManagerId) {
    // The new profile does not have an _id yet, so self-reporting is
    // impossible; validate organization/status and preserve the chain.
    manager = await findEmployeeInOrg(organizationId, data.reportingManagerId);
    if (!manager) throw createError(400, "Reporting manager does not belong to this organization");
    if (manager.employmentStatus !== "active") throw createError(400, "Reporting manager must be an active employee");
  }

  const employee = await Employee.create({
    employeeId: data.employeeId,
    user: data.userId,
    organization: organizationId,
    fullName: data.fullName,
    email: data.email || user.email,
    designation: data.designation || "",
    department: department?._id || null,
    reportingManagerId: manager?._id || null,
    employmentType: data.employmentType || "full-time",
    employmentStatus: data.employmentStatus || "active",
    joiningDate: data.joiningDate || null,
    phoneNumber: data.phoneNumber || "",
    profileInfo: data.profileInfo || "",
    skills: data.skills || [],
  });

  await auditService.recordAudit({
    organizationId,
    actor: req.user,
    action: "employee.created",
    entityType: "employee",
    entityId: employee._id,
    summary: `Created employee profile ${employee.employeeId} (${employee.fullName})`,
    metadata: { employeeId: employee.employeeId, userId: String(data.userId) },
    req,
  });

  return presentEmployees(req, await populateEmployee(employee));
}

async function listEmployees(req, query = {}) {
  const organizationId = req.organization._id;
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const filter = { organization: organizationId };

  const search = String(query.search || "").trim();
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ fullName: regex }, { employeeId: regex }, { designation: regex }];
  }
  if (query.departmentId) filter.department = query.departmentId;
  if (query.employmentStatus) filter.employmentStatus = query.employmentStatus;
  if (query.employmentType) filter.employmentType = query.employmentType;
  if (query.skill) filter.skills = new RegExp(escapeRegex(String(query.skill)), "i");
  if (query.reportingManagerId) filter.reportingManagerId = query.reportingManagerId;

  const [total, employees] = await Promise.all([
    Employee.countDocuments(filter),
    Employee.find(filter)
      .populate(EMPLOYEE_POPULATE)
      .sort({ fullName: 1, employeeId: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);

  return {
    data: await presentEmployees(req, employees),
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

async function getEmployee(req, employeeId) {
  const employee = await findEmployeeInOrg(req.organization._id, employeeId);
  if (!employee) throw createError(404, "Employee not found");

  const populated = await populateEmployee(employee);
  return presentEmployees(req, populated);
}

async function updateEmployee(req, employeeId, data) {
  const employee = await findEmployeeInOrg(req.organization._id, employeeId);
  if (!employee) throw createError(404, "Employee not found");

  if (data.email !== undefined) employee.email = data.email || "";
  if (data.fullName !== undefined) employee.fullName = data.fullName;
  if (data.designation !== undefined) employee.designation = data.designation;
  if (data.employmentType !== undefined) employee.employmentType = data.employmentType;
  if (data.joiningDate !== undefined) employee.joiningDate = data.joiningDate;
  if (data.phoneNumber !== undefined) employee.phoneNumber = data.phoneNumber;
  if (data.skills !== undefined) employee.skills = data.skills;
  if (data.profileInfo !== undefined) employee.profileInfo = data.profileInfo;

  await employee.save();
  await auditService.recordAudit({
    organizationId: req.organization._id,
    actor: req.user,
    action: "employee.updated",
    entityType: "employee",
    entityId: employee._id,
    summary: `Updated employee ${employee.employeeId} (${employee.fullName})`,
    metadata: { changedFields: Object.keys(data) },
    req,
  });
  return presentEmployees(req, await populateEmployee(employee));
}

async function updateEmploymentStatus(req, employeeId, employmentStatus) {
  const employee = await findEmployeeInOrg(req.organization._id, employeeId);
  if (!employee) throw createError(404, "Employee not found");

  if (employmentStatus !== "active") {
    const directReports = await getDirectReports(req.organization._id, employee._id);
    if (directReports.length > 0) {
      throw createError(409, "Reassign direct reports before deactivating or placing this employee on leave");
    }
    if (String(employee._id) === String(employee.reportingManagerId || "")) {
      throw createError(400, "Invalid reporting relationship");
    }
  }

  employee.employmentStatus = employmentStatus;
  await employee.save();
  await auditService.recordAudit({
    organizationId: req.organization._id,
    actor: req.user,
    action: "employee.status_updated",
    entityType: "employee",
    entityId: employee._id,
    summary: `Updated status for ${employee.employeeId} to ${employmentStatus}`,
    metadata: { employmentStatus },
    req,
  });
  return presentEmployees(req, await populateEmployee(employee));
}

async function transferEmployee(req, employeeId, departmentId) {
  const employee = await findEmployeeInOrg(req.organization._id, employeeId);
  if (!employee) throw createError(404, "Employee not found");

  const department = await validateDepartmentReference(req.organization._id, departmentId);
  employee.department = department?._id || null;

  // A department head belongs to the head's department by definition;
  // transferring the head elsewhere clears that leadership assignment.
  await Department.updateMany(
    { organization: req.organization._id, departmentHead: employee._id },
    { $set: { departmentHead: null } }
  );

  await employee.save();
  await auditService.recordAudit({
    organizationId: req.organization._id,
    actor: req.user,
    action: "employee.transferred",
    entityType: "employee",
    entityId: employee._id,
    summary: `Transferred ${employee.employeeId} to ${department ? department.name : "Unassigned"}`,
    metadata: { departmentId: department ? String(department._id) : null },
    req,
  });
  return presentEmployees(req, await populateEmployee(employee));
}

async function assignReportingManager(req, employeeId, reportingManagerId) {
  const employee = await findEmployeeInOrg(req.organization._id, employeeId);
  if (!employee) throw createError(404, "Employee not found");

  await validateReportingManager(req.organization._id, employee._id, reportingManagerId, { allowClear: true });
  employee.reportingManagerId = reportingManagerId || null;
  await employee.save();
  await auditService.recordAudit({
    organizationId: req.organization._id,
    actor: req.user,
    action: "employee.manager_assigned",
    entityType: "employee",
    entityId: employee._id,
    summary: `Updated reporting manager for ${employee.employeeId}`,
    metadata: { reportingManagerId: reportingManagerId ? String(reportingManagerId) : null },
    req,
  });
  return presentEmployees(req, await populateEmployee(employee));
}

async function getMyEmployeeProfile(req) {
  const employee = await Employee.findOne({
    organization: req.organization._id,
    user: req.user._id,
  });
  if (!employee) throw createError(404, "Employee profile not found for the current user in this organization");
  return presentEmployees(req, await populateEmployee(employee));
}

async function updateMyProfile(req, data) {
  const employee = await Employee.findOne({
    organization: req.organization._id,
    user: req.user._id,
  });
  if (!employee) throw createError(404, "Employee profile not found for the current user in this organization");

  if (data.phoneNumber !== undefined) employee.phoneNumber = data.phoneNumber;
  if (data.skills !== undefined) employee.skills = data.skills;
  if (data.profileInfo !== undefined) employee.profileInfo = data.profileInfo;
  await employee.save();
  await auditService.recordAudit({
    organizationId: req.organization._id,
    actor: req.user,
    action: "employee.updated",
    entityType: "employee",
    entityId: employee._id,
    summary: `Updated employee ${employee.employeeId} (${employee.fullName})`,
    metadata: { changedFields: Object.keys(data) },
    req,
  });
  return presentEmployees(req, await populateEmployee(employee));
}

async function createDepartment(req, data) {
  const organizationId = req.organization._id;
  const normalizedName = data.name.trim();
  const duplicate = await Department.findOne({
    organization: organizationId,
    name: { $regex: `^${escapeRegex(normalizedName)}$`, $options: "i" },
  });
  if (duplicate) throw createError(409, "Department name already exists in this organization");

  let department = await Department.create({
    name: normalizedName,
    description: data.description || "",
    departmentHead: null,
    organization: organizationId,
    createdBy: req.user._id,
  });

  if (data.departmentHeadId) {
    await validateDepartmentHead(organizationId, department._id, data.departmentHeadId);
    department.departmentHead = data.departmentHeadId;
    department = await department.save();
  }

  await auditService.recordAudit({
    organizationId,
    actor: req.user,
    action: "department.created",
    entityType: "department",
    entityId: department._id,
    summary: `Created department "${department.name}"`,
    req,
  });

  return enrichDepartment(department);
}

async function enrichDepartment(department) {
  if (!department) return null;
  const plain = typeof department.toObject === "function" ? department.toObject() : { ...department };
  plain.employeeCount = await Employee.countDocuments({
    organization: plain.organization,
    department: plain._id,
  });
  return plain;
}

async function listDepartments(req, query = {}) {
  const filter = { organization: req.organization._id };
  const search = String(query.search || "").trim();
  if (search) filter.name = new RegExp(escapeRegex(search), "i");

  const departments = await Department.find(filter)
    .populate("departmentHead", "fullName employeeId designation employmentStatus")
    .sort({ name: 1, createdAt: 1 });
  return Promise.all(departments.map((department) => enrichDepartment(department)));
}

async function getDepartment(req, departmentId) {
  const department = await Department.findOne({
    _id: departmentId,
    organization: req.organization._id,
  }).populate("departmentHead", "fullName employeeId designation employmentStatus");
  if (!department) throw createError(404, "Department not found");
  return enrichDepartment(department);
}

async function updateDepartment(req, departmentId, data) {
  const department = await Department.findOne({
    _id: departmentId,
    organization: req.organization._id,
  });
  if (!department) throw createError(404, "Department not found");

  if (data.name !== undefined) {
    const normalizedName = data.name.trim();
    const duplicate = await Department.findOne({
      organization: req.organization._id,
      name: { $regex: `^${escapeRegex(normalizedName)}$`, $options: "i" },
      _id: { $ne: department._id },
    });
    if (duplicate) throw createError(409, "Department name already exists in this organization");
    department.name = normalizedName;
  }
  if (data.description !== undefined) department.description = data.description;

  await department.save();
  await auditService.recordAudit({
    organizationId: req.organization._id,
    actor: req.user,
    action: "department.updated",
    entityType: "department",
    entityId: department._id,
    summary: `Updated department "${department.name}"`,
    metadata: { changedFields: Object.keys(data) },
    req,
  });
  return getDepartment(req, department._id);
}

async function deleteDepartment(req, departmentId) {
  const department = await Department.findOne({
    _id: departmentId,
    organization: req.organization._id,
  });
  if (!department) throw createError(404, "Department not found");

  const count = await Employee.countDocuments({
    organization: req.organization._id,
    department: department._id,
  });
  if (count > 0) {
    throw createError(409, "Department contains employees and cannot be deleted safely");
  }

  const deptName = department.name;
  await department.deleteOne();
  await auditService.recordAudit({
    organizationId: req.organization._id,
    actor: req.user,
    action: "department.deleted",
    entityType: "department",
    entityId: department._id,
    summary: `Deleted department "${deptName}"`,
    req,
  });
  return { _id: department._id };
}

async function assignDepartmentHead(req, departmentId, departmentHeadId) {
  const department = await Department.findOne({
    _id: departmentId,
    organization: req.organization._id,
  });
  if (!department) throw createError(404, "Department not found");

  await validateDepartmentHead(req.organization._id, department._id, departmentHeadId);
  department.departmentHead = departmentHeadId || null;
  await department.save();
  await auditService.recordAudit({
    organizationId: req.organization._id,
    actor: req.user,
    action: "department.head_assigned",
    entityType: "department",
    entityId: department._id,
    summary: `Updated head for department "${department.name}"`,
    metadata: { departmentHeadId: departmentHeadId ? String(departmentHeadId) : null },
    req,
  });
  return getDepartment(req, department._id);
}

async function listDepartmentMembers(req, departmentId) {
  const department = await Department.findOne({
    _id: departmentId,
    organization: req.organization._id,
  });
  if (!department) throw createError(404, "Department not found");

  const employees = await Employee.find({
    organization: req.organization._id,
    department: department._id,
  })
    .populate(EMPLOYEE_POPULATE)
    .sort({ fullName: 1, employeeId: 1 });
  return presentEmployees(req, employees);
}

async function getMyManager(req) {
  const employee = await Employee.findOne({
    organization: req.organization._id,
    user: req.user._id,
  });
  if (!employee) throw createError(404, "Employee profile not found for the current user in this organization");
  if (!employee.reportingManagerId) return null;
  const manager = await findEmployeeInOrg(req.organization._id, employee.reportingManagerId);
  if (!manager) return null;
  const populated = await populateEmployee(manager);
  return presentEmployees(req, populated);
}

async function getDirectReportsForEmployee(req, employeeId) {
  const employee = await findEmployeeInOrg(req.organization._id, employeeId);
  if (!employee) throw createError(404, "Employee not found");

  const role = req.membership.role;
  const isSelf = sameId(employee.user, req.user._id);
  const isAssignedManager = hasPermission(role, "reporting:view") && (role === "admin" || role === "manager" || isSelf);
  // reporting:view is granted to all roles for their relevant hierarchy;
  // members may only inspect their own direct reports here.
  if (!isAssignedManager) throw createError(403, "Forbidden: insufficient permissions");

  const reports = await Employee.find({
    organization: req.organization._id,
    reportingManagerId: employee._id,
  })
    .populate(EMPLOYEE_POPULATE)
    .sort({ fullName: 1, createdAt: 1 });
  return presentEmployees(req, reports);
}

async function getWorkforceStats(req) {
  const organizationId = req.organization._id;
  const [totalEmployees, totalDepartments, active, onLeave, inactive, departmentDistribution] = await Promise.all([
    Employee.countDocuments({ organization: organizationId }),
    Department.countDocuments({ organization: organizationId }),
    Employee.countDocuments({ organization: organizationId, employmentStatus: "active" }),
    Employee.countDocuments({ organization: organizationId, employmentStatus: "on-leave" }),
    Employee.countDocuments({ organization: organizationId, employmentStatus: "inactive" }),
    Employee.aggregate([
      { $match: { organization: organizationId } },
      { $group: { _id: "$department", count: { $sum: 1 } } },
    ]),
  ]);

  const departments = await Department.find({ organization: organizationId }).select("_id name");
  const byId = new Map(departments.map((department) => [String(department._id), department.name]));
  const distribution = departmentDistribution.map((entry) => ({
    departmentId: entry._id,
    departmentName: entry._id ? byId.get(String(entry._id)) || "Unknown department" : "Unassigned",
    count: entry.count,
  })).sort((a, b) => b.count - a.count || a.departmentName.localeCompare(b.departmentName));

  return {
    totalEmployees,
    totalDepartments,
    activeEmployees: active,
    employeesOnLeave: onLeave,
    inactiveEmployees: inactive,
    departmentDistribution: distribution,
  };
}

module.exports = {
  createEmployee,
  listEmployees,
  getEmployee,
  updateEmployee,
  updateEmploymentStatus,
  transferEmployee,
  assignReportingManager,
  getMyEmployeeProfile,
  updateMyProfile,
  createDepartment,
  listDepartments,
  getDepartment,
  updateDepartment,
  deleteDepartment,
  assignDepartmentHead,
  listDepartmentMembers,
  getMyManager,
  getDirectReportsForEmployee,
  getWorkforceStats,
  // Exported for focused unit-style verification in backend tests.
  validateReportingManager,
  validateDepartmentHead,
};
