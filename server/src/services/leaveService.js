const LeaveRequest = require("../models/LeaveRequest");
const Employee = require("../models/Employee");
const Task = require("../models/Task");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const startOfDay = (d) => {
  const date = new Date(d);
  date.setHours(0, 0, 0, 0);
  return date;
};
const endOfDay = (d) => {
  const date = startOfDay(d);
  date.setHours(23, 59, 59, 999);
  return date;
};

// Business-day (Mon–Fri) inclusive count. Documented simplification:
// public holidays are not modelled; no payroll/statutory calculations.
function businessDaysBetween(start, end) {
  let cursor = startOfDay(start);
  const last = startOfDay(end);
  let count = 0;
  while (cursor <= last) {
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) count += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

const OVERLAP__STATUSES = ["pending", "approved"];

async function findOverlapping(organizationId, employeeId, startDate, endDate, excludeId = null) {
  const query = {
    organization: organizationId,
    employee: employeeId,
    status: { $in: OVERLAP__STATUSES },
    startDate: { $lte: endOfDay(endDate) },
    endDate: { $gte: startOfDay(startDate) },
  };
  if (excludeId) query._id = { $ne: excludeId };
  return LeaveRequest.find(query).select("_id startDate endDate status leaveType");
}

async function submitLeaveRequest(req, body) {
  const { leaveType, startDate, endDate, reason } = body;
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw createError(400, "Invalid leave dates");
  }
  if (startOfDay(end) < startOfDay(start)) {
    throw createError(400, "End date must be on or after the start date");
  }

  const employee = await Employee.findOne({
    organization: req.organization._id,
    user: req.user._id,
  });
  if (!employee) {
    throw createError(404, "No employee profile found for your account in this organization");
  }

  const overlap = await findOverlapping(req.organization._id, employee._id, start, end);
  if (overlap.length > 0) {
    throw createError(409, "The requested period overlaps an existing pending or approved leave request");
  }

  return LeaveRequest.create({
    organization: req.organization._id,
    employee: employee._id,
    user: req.user._id,
    leaveType,
    startDate: startOfDay(start),
    endDate: endOfDay(end),
    totalDays: businessDaysBetween(start, end),
    reason,
    status: "pending",
  });
}

async function listMyLeaveRequests(req) {
  return LeaveRequest.find({ organization: req.organization._id, user: req.user._id })
    .populate("reviewer", "name email")
    .sort({ createdAt: -1 });
}

// Manager review scope: direct reports only (their Employee profile's
// reportingManagerId points at the manager's Employee profile).
async function getDirectReportUserIds(req) {
  const managerProfile = await Employee.findOne({
    organization: req.organization._id,
    user: req.user._id,
  }).select("_id");
  if (!managerProfile) return [];
  const reports = await Employee.find({
    organization: req.organization._id,
    reportingManagerId: managerProfile._id,
  }).select("user");
  return reports.map((r) => String(r.user));
}

async function listReviewableLeaveRequests(req, query = {}) {
  const filter = { organization: req.organization._id };
  if (query.status) filter.status = query.status;
  if (query.leaveType) filter.leaveType = query.leaveType;

  if (req.membership.role === "manager") {
    const reportIds = await getDirectReportUserIds(req);
    filter.user = { $in: reportIds.length ? reportIds : [null] };
  }
  // Admin: organization-wide. Employees never reach here (403 in controller).

  if (query.search) {
    const regex = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.reason = regex;
  }
  return LeaveRequest.find(filter)
    .populate("user reviewer", "name email")
    .populate("employee", "fullName employeeId designation")
    .sort({ createdAt: -1 });
}

async function cancelLeaveRequest(req, leaveId) {
  const leave = await LeaveRequest.findOne({
    _id: leaveId,
    organization: req.organization._id,
  });
  if (!leave) throw createError(404, "Leave request not found");

  const isOwner = String(leave.user) === String(req.user._id);
  const isAdmin = req.membership.role === "admin";
  if (!isOwner && !isAdmin) throw createError(403, "Forbidden: only the requester or an Admin can cancel this request");

  if (leave.status === "rejected" || leave.status === "cancelled") {
    throw createError(409, `Leave request is already ${leave.status}`);
  }
  // Approved leave for the past cannot be cancelled retroactively;
  // pending can always be withdrawn by the owner (or Admin).
  if (leave.status === "approved" && endOfDay(leave.endDate) < startOfDay(new Date())) {
    throw createError(409, "Approved leave in the past cannot be cancelled");
  }

  leave.status = "cancelled";
  leave.reviewHistory = leave.reviewHistory || [];
  leave.reviewHistory.push({
    actor: req.user._id,
    decision: "cancelled",
    reviewerRemarks: "",
    at: new Date(),
  });
  await leave.save();
  return leave;
}

async function reviewLeaveRequest(req, leaveId, { decision, reviewerRemarks = "" }) {
  const leave = await LeaveRequest.findOne({
    _id: leaveId,
    organization: req.organization._id,
  });
  if (!leave) throw createError(404, "Leave request not found");

  // No self-approval, ever.
  if (String(leave.user) === String(req.user._id)) {
    throw createError(403, "You cannot review your own leave request");
  }

  const role = req.membership.role;
  if (role === "manager") {
    const reportIds = await getDirectReportUserIds(req);
    if (!reportIds.includes(String(leave.user))) {
      throw createError(403, "Managers can only review leave requests from their direct reports");
    }
  } else if (role !== "admin") {
    throw createError(403, "Forbidden: insufficient permissions");
  }

  // Atomic conditional transition: exactly one reviewer wins.
  const updated = await LeaveRequest.findOneAndUpdate(
    { _id: leave._id, status: "pending" },
    {
      $set: {
        status: decision,
        reviewer: req.user._id,
        reviewerRemarks: reviewerRemarks || "",
      },
      $push: {
        reviewHistory: {
          actor: req.user._id,
          decision,
          reviewerRemarks: reviewerRemarks || "",
          at: new Date(),
        },
      },
    },
    { new: true }
  );
  if (!updated) {
    throw createError(409, "This leave request has already been processed");
  }
  return updated;
}

// ---- Availability & workload ---------------------------------------------

async function getEmployeeWorkload(organizationId, userId, from, to) {
  const filter = {
    organization: organizationId,
    assignee: userId,
    status: { $ne: "done" },
  };
  if (from || to) {
    const windowFilter = { $or: [] };
    if (from) windowFilter.$or.push({ dueDate: { $gte: startOfDay(from) } }, { startDate: { $gte: startOfDay(from) } });
    if (to) windowFilter.$or.push({ dueDate: { $lte: endOfDay(to) } }, { startDate: { $lte: endOfDay(to) } });
    const tasks = await Task.find(filter).select("dueDate startDate estimatedHours status");
    return tasks.filter((t) => {
      const taskStart = t.startDate ? new Date(t.startDate) : null;
      const taskDue = t.dueDate ? new Date(t.dueDate) : null;
      if (from && taskDue && taskDue < startOfDay(from)) return false;
      if (to && taskStart && taskStart > endOfDay(to)) return false;
      return true;
    });
  }
  return Task.find(filter).select("dueDate startDate estimatedHours status");
}

function summarizeWorkload(tasks) {
  const estimatedHours = tasks.reduce((sum, t) => sum + Number(t.estimatedHours || 0), 0);
  const now = new Date();
  const overdueCount = tasks.filter(
    (t) => t.dueDate && new Date(t.dueDate) < now && t.status !== "done"
  ).length;
  return { openTaskCount: tasks.length, estimatedHours, overdueCount };
}

function deriveAvailabilityStatus(employmentStatus, currentLeaves = []) {
  if (employmentStatus === "inactive") return "Unavailable";
  if (employmentStatus === "on-leave" || currentLeaves.length > 0) return "On Leave";
  return "Available";
}

/**
 * Batch-computes current date-aware availability and upcoming approved leaves
 * for one or many employee profiles using a single MongoDB query.
 * Does not mutate employmentStatus; pending/rejected/past leaves are excluded.
 */
async function getEmployeeAvailabilityMap(organizationId, employees, referenceDate = new Date()) {
  const list = Array.isArray(employees) ? employees : employees ? [employees] : [];
  const map = new Map();
  if (list.length === 0) return map;

  const todayStart = startOfDay(referenceDate);
  const todayEnd = endOfDay(referenceDate);
  const employeeIds = list.map((e) => e._id);

  const approvedLeaves = await LeaveRequest.find({
    organization: organizationId,
    employee: { $in: employeeIds },
    status: "approved",
    endDate: { $gte: todayStart },
  })
    .select("_id employee leaveType startDate endDate totalDays")
    .sort({ startDate: 1 })
    .lean();

  const byEmployee = new Map();
  for (const leave of approvedLeaves) {
    const key = String(leave.employee);
    if (!byEmployee.has(key)) byEmployee.set(key, { current: [], upcoming: [] });
    const start = new Date(leave.startDate);
    const end = new Date(leave.endDate);
    const item = {
      _id: leave._id,
      leaveType: leave.leaveType,
      startDate: leave.startDate,
      endDate: leave.endDate,
      totalDays: leave.totalDays,
    };
    if (start <= todayEnd && end >= todayStart) {
      byEmployee.get(key).current.push(item);
    } else if (start > todayEnd) {
      byEmployee.get(key).upcoming.push(item);
    }
  }

  for (const employee of list) {
    const key = String(employee._id);
    const entry = byEmployee.get(key) || { current: [], upcoming: [] };
    const availabilityStatus = deriveAvailabilityStatus(employee.employmentStatus, entry.current);
    map.set(key, {
      availabilityStatus,
      available: availabilityStatus === "Available",
      currentLeave: entry.current[0] || null,
      upcomingLeave: entry.upcoming,
    });
  }

  return map;
}

// Date-aware availability for one employee profile over [from,to]
// (defaults: today only). Approved FUTURE leave does not make someone
// unavailable today — overlap is tested against the requested window.
async function computeAvailability(employee, from, to) {
  const windowStart = from ? startOfDay(from) : startOfDay(new Date());
  const windowEnd = to ? endOfDay(to) : endOfDay(new Date());

  const reasons = [];
  if (employee.employmentStatus !== "active") {
    reasons.push(`employment status is ${employee.employmentStatus}`);
  }
  const approvedLeave = await LeaveRequest.find({
    organization: employee.organization,
    employee: employee._id,
    status: "approved",
    startDate: { $lte: windowEnd },
    endDate: { $gte: windowStart },
  }).select("_id leaveType startDate endDate");

  if (approvedLeave.length > 0) {
    reasons.push(`approved leave (${approvedLeave.map((l) => l.leaveType).join(", ")}) overlaps the requested period`);
  }

  const tasks = await getEmployeeWorkload(employee.organization, employee.user, windowStart, windowEnd);
  const workload = summarizeWorkload(tasks);
  const availabilityStatus = deriveAvailabilityStatus(employee.employmentStatus, approvedLeave);

  return {
    employeeId: employee._id,
    userId: employee.user,
    fullName: employee.fullName,
    available: reasons.length === 0,
    availabilityStatus,
    reasons,
    approvedLeave: approvedLeave.map((l) => ({
      _id: l._id, leaveType: l.leaveType, startDate: l.startDate, endDate: l.endDate,
    })),
    workload,
  };
}

module.exports = {
  businessDaysBetween,
  submitLeaveRequest,
  listMyLeaveRequests,
  listReviewableLeaveRequests,
  cancelLeaveRequest,
  reviewLeaveRequest,
  getDirectReportUserIds,
  getEmployeeWorkload,
  summarizeWorkload,
  computeAvailability,
  deriveAvailabilityStatus,
  getEmployeeAvailabilityMap,
  startOfDay,
  endOfDay,
};
