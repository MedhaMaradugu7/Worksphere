const Employee = require("../models/Employee");
const LeaveRequest = require("../models/LeaveRequest");
const Project = require("../models/Project");
const Task = require("../models/Task");
const leaveService = require("./leaveService");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

// Deterministic thresholds (documented assumptions):
// - > 40 estimated open hours in the window = excessive workload (soft)
// - >= 8 open tasks in the window = heavy load (soft)
// Hard conflicts (always reject): inactive employee, cross-org, non-member
// (asserted by callers), employee without an active profile membership.
const EXCESSIVE_HOURS = 40;
const HEAVY_TASK_COUNT = 8;

async function listAvailability(req, query = {}) {
  const baseDate = query.date ? new Date(query.date) : null;
  const from = query.from ? new Date(query.from) : baseDate || new Date();
  const to = query.to ? new Date(query.to) : baseDate || new Date(from);
  const windowStart = leaveService.startOfDay(from);
  const windowEnd = leaveService.endOfDay(to);
  const filter = { organization: req.organization._id };
  if (query.departmentId) filter.department = query.departmentId;

  const employees = await Employee.find(filter)
    .populate("department", "name")
    .sort({ fullName: 1 })
    .lean();

  if (employees.length === 0) return { from, to, employees: [] };

  const employeeIds = employees.map((e) => e._id);
  const userIds = employees.map((e) => e.user);

  const [approvedLeaves, openTasks] = await Promise.all([
    LeaveRequest.find({
      organization: req.organization._id,
      employee: { $in: employeeIds },
      status: "approved",
      startDate: { $lte: windowEnd },
      endDate: { $gte: windowStart },
    })
      .select("_id employee leaveType startDate endDate")
      .lean(),
    Task.find({
      organization: req.organization._id,
      assignee: { $in: userIds },
      status: { $ne: "done" },
    })
      .select("assignee dueDate startDate estimatedHours status")
      .lean(),
  ]);

  const leavesByEmp = new Map();
  for (const l of approvedLeaves) {
    const key = String(l.employee);
    if (!leavesByEmp.has(key)) leavesByEmp.set(key, []);
    leavesByEmp.get(key).push({ _id: l._id, leaveType: l.leaveType, startDate: l.startDate, endDate: l.endDate });
  }

  const tasksByUser = new Map();
  for (const t of openTasks) {
    const key = String(t.assignee);
    if (!tasksByUser.has(key)) tasksByUser.set(key, []);
    const taskStart = t.startDate ? new Date(t.startDate) : null;
    const taskDue = t.dueDate ? new Date(t.dueDate) : null;
    if (taskDue && taskDue < windowStart) continue;
    if (taskStart && taskStart > windowEnd) continue;
    tasksByUser.get(key).push(t);
  }

  const results = employees.map((employee) => {
    const approvedLeave = leavesByEmp.get(String(employee._id)) || [];
    const reasons = [];
    if (employee.employmentStatus !== "active") {
      reasons.push(`employment status is ${employee.employmentStatus}`);
    }
    if (approvedLeave.length > 0) {
      reasons.push(`approved leave (${approvedLeave.map((l) => l.leaveType).join(", ")}) overlaps the requested period`);
    }
    const workload = leaveService.summarizeWorkload(tasksByUser.get(String(employee.user)) || []);
    const availabilityStatus = leaveService.deriveAvailabilityStatus(employee.employmentStatus, approvedLeave);
    return {
      userId: employee.user,
      fullName: employee.fullName,
      available: reasons.length === 0,
      availabilityStatus,
      reasons,
      approvedLeave,
      workload,
      employeeId: employee.employeeId,
      designation: employee.designation || "",
      department: employee.department || null,
      employmentStatus: employee.employmentStatus,
    };
  });

  return { from, to, employees: results };
}

async function listWorkload(req, query = {}) {
  const from = query.from ? new Date(query.from) : null;
  const to = query.to ? new Date(query.to) : null;
  const filter = { organization: req.organization._id };
  if (query.departmentId) filter.department = query.departmentId;

  const employees = await Employee.find(filter)
    .populate("department", "name")
    .select("user fullName employeeId designation department employmentStatus")
    .sort({ fullName: 1 });

  const rows = await Promise.all(
    employees.map(async (employee) => {
      const tasks = await leaveService.getEmployeeWorkload(
        req.organization._id, employee.user, from, to
      );
      const summary = leaveService.summarizeWorkload(tasks);
      const conflict = summary.estimatedHours > EXCESSIVE_HOURS || summary.openTaskCount >= HEAVY_TASK_COUNT;
      return {
        employeeId: employee._id,
        businessId: employee.employeeId,
        userId: employee.user,
        fullName: employee.fullName,
        designation: employee.designation || "",
        department: employee.department || null,
        employmentStatus: employee.employmentStatus,
        ...summary,
        potentialConflict: conflict,
        conflictReason: conflict
          ? summary.estimatedHours > EXCESSIVE_HOURS
            ? `${summary.estimatedHours}h estimated open work exceeds ${EXCESSIVE_HOURS}h threshold`
            : `${summary.openTaskCount} open tasks reaches the ${HEAVY_TASK_COUNT}-task threshold`
          : null,
      };
    })
  );
  rows.sort((a, b) => b.estimatedHours - a.estimatedHours || b.openTaskCount - a.openTaskCount);
  return { from, to, employees: rows };
}

/**
 * Assignment conflict check for (re)assigning a task to a user.
 * Returns { hard: [...], soft: [...] } human-readable reasons.
 * Hard conflicts must reject; soft conflicts warn and may be overridden
 * by an authorized caller passing confirmConflicts=true.
 */
async function checkAssignmentConflicts(req, { userId, taskStart, taskDue, excludeTaskId = null }) {
  const hard = [];
  const soft = [];
  if (!userId) return { hard, soft };

  const from = taskStart ? new Date(taskStart) : new Date();
  const to = taskDue ? new Date(taskDue) : from;

  const [employee, rawTasks] = await Promise.all([
    Employee.findOne({
      organization: req.organization._id,
      user: userId,
    }).lean(),
    leaveService.getEmployeeWorkload(req.organization._id, userId, from, to),
  ]);

  if (employee && employee.employmentStatus === "inactive") {
    hard.push("Assignee's employment status is inactive");
  }

  if (employee) {
    const approvedLeave = await LeaveRequest.find({
      organization: req.organization._id,
      employee: employee._id,
      status: "approved",
      startDate: { $lte: leaveService.endOfDay(to) },
      endDate: { $gte: leaveService.startOfDay(from) },
    })
      .select("_id leaveType startDate endDate")
      .lean();
    if (approvedLeave.length > 0) {
      soft.push(`Assignee has approved leave (${approvedLeave.map((l) => l.leaveType).join(", ")}) overlapping the task schedule`);
    }

    if (employee.employmentStatus === "on-leave") {
      soft.push("Assignee's employment status is currently on-leave");
    }
  }

  const tasks = rawTasks.filter((t) => !excludeTaskId || String(t._id) !== String(excludeTaskId));
  const summary = leaveService.summarizeWorkload(tasks);
  if (summary.estimatedHours > EXCESSIVE_HOURS) {
    soft.push(`Assignee already carries ${summary.estimatedHours}h of estimated open work (threshold ${EXCESSIVE_HOURS}h)`);
  }
  if (summary.openTaskCount >= HEAVY_TASK_COUNT) {
    soft.push(`Assignee already has ${summary.openTaskCount} open tasks (threshold ${HEAVY_TASK_COUNT})`);
  }
  if (summary.overdueCount > 0) {
    soft.push(`Assignee has ${summary.overdueCount} overdue task(s)`);
  }

  return { hard, soft };
}

// Enforces the contract at assignment time. Throws 400-hard / 409-soft
// (without confirm). Returns the conflicts object when assignable.
async function assertAssignable(req, params) {
  const conflicts = await checkAssignmentConflicts(req, params);
  if (conflicts.hard.length > 0) {
    throw createError(400, `Assignment rejected: ${conflicts.hard.join("; ")}`);
  }
  if (conflicts.soft.length > 0 && !params.confirmConflicts) {
    const err = createError(409, "Assignment has workload or scheduling conflicts; confirm to proceed");
    err.code = "ASSIGNMENT_CONFLICT";
    err.conflicts = conflicts;
    throw err;
  }
  return conflicts;
}

/**
 * Deterministic employee recommendation scoring (no external AI APIs).
 * Considers: active status, leave/availability in [from, to], current
 * workload, requested skills, department match, and project membership.
 */
async function recommendEmployees(req, query = {}) {
  const organizationId = req.organization._id;
  const from = query.from ? new Date(query.from) : new Date();
  const to = query.to ? new Date(query.to) : new Date(from);

  let project = null;
  if (query.projectId) {
    project = await Project.findOne({ _id: query.projectId, organization: organizationId })
      .select("owner members");
    if (!project) {
      throw createError(404, "Project not found");
    }
  }

  const projectUserIds = new Set(
    project
      ? [String(project.owner), ...(project.members || []).map((m) => String(m))]
      : []
  );

  const requestedSkills = String(query.skill || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const filter = { organization: organizationId };
  if (query.departmentId) filter.department = query.departmentId;

  const employees = await Employee.find(filter)
    .populate("department", "name")
    .sort({ fullName: 1 });

  const candidates = await Promise.all(
    employees.map(async (employee) => {
      const availability = await leaveService.computeAvailability(employee, from, to);
      const isInactive = employee.employmentStatus === "inactive";
      const isProjectMember = project ? projectUserIds.has(String(employee.user)) : false;
      const empSkills = (employee.skills || []).map((s) => String(s).toLowerCase());
      const matchedSkills = requestedSkills.filter((reqSkill) =>
        empSkills.some((es) => es.includes(reqSkill))
      );

      let score = 0;
      const reasons = [];

      if (isInactive) {
        score -= 100;
        reasons.push("Inactive employee (ineligible)");
      } else if (availability.available) {
        score += 40;
        reasons.push("Available during selected dates");
      } else {
        score -= 30;
        reasons.push(`Unavailable: ${availability.reasons.join("; ")}`);
      }

      const { openTaskCount, estimatedHours, overdueCount } = availability.workload;
      if (estimatedHours <= 20 && openTaskCount < 4) {
        score += 25;
        reasons.push(`Light workload (${openTaskCount} open tasks, ${estimatedHours}h)`);
      } else if (estimatedHours <= EXCESSIVE_HOURS && openTaskCount < HEAVY_TASK_COUNT) {
        score += 10;
        reasons.push(`Manageable workload (${openTaskCount} open tasks, ${estimatedHours}h)`);
      } else {
        score -= 20;
        reasons.push(`Heavy workload (${openTaskCount} open tasks, ${estimatedHours}h)`);
      }

      if (overdueCount > 0) {
        score -= 5 * Math.min(overdueCount, 3);
        reasons.push(`${overdueCount} overdue task(s)`);
      }

      if (requestedSkills.length > 0) {
        if (matchedSkills.length > 0) {
          score += 30 * matchedSkills.length;
          reasons.push(`Matches skill(s): ${matchedSkills.join(", ")}`);
        } else {
          reasons.push("No requested skill match");
        }
      }

      if (project) {
        if (isProjectMember) {
          score += 20;
          reasons.push("Already on project team");
        } else {
          reasons.push("Not currently on project team");
        }
      }

      if (query.departmentId && employee.department && String(employee.department._id) === String(query.departmentId)) {
        score += 10;
        reasons.push("Matches department filter");
      }

      return {
        employeeId: employee._id,
        businessId: employee.employeeId,
        userId: employee.user,
        fullName: employee.fullName,
        designation: employee.designation || "",
        department: employee.department || null,
        employmentStatus: employee.employmentStatus,
        skills: employee.skills || [],
        matchedSkills,
        isProjectMember,
        available: availability.available,
        workload: availability.workload,
        eligible: !isInactive,
        score,
        reasons,
      };
    })
  );

  candidates.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    if (a.workload.estimatedHours !== b.workload.estimatedHours) {
      return a.workload.estimatedHours - b.workload.estimatedHours;
    }
    return a.fullName.localeCompare(b.fullName);
  });

  return {
    from,
    to,
    criteria: {
      projectId: query.projectId || null,
      departmentId: query.departmentId || null,
      skill: query.skill || null,
    },
    recommendations: candidates,
  };
}

module.exports = {
  EXCESSIVE_HOURS,
  HEAVY_TASK_COUNT,
  listAvailability,
  listWorkload,
  checkAssignmentConflicts,
  assertAssignable,
  recommendEmployees,
};
