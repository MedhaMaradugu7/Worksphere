const Employee = require("../models/Employee");
const Department = require("../models/Department");
const Project = require("../models/Project");
const Task = require("../models/Task");
const LeaveRequest = require("../models/LeaveRequest");
const leaveService = require("./leaveService");

const PROJECT_STATUSES = ["planning", "active", "on-hold", "completed", "archived", "cancelled"];
const TASK_STATUSES = ["todo", "in-progress", "in-review", "blocked", "done"];

function countByField(docs, field, allowedKeys) {
  const counts = Object.fromEntries(allowedKeys.map((k) => [k, 0]));
  for (const doc of docs) {
    const val = doc[field];
    if (val && Object.prototype.hasOwnProperty.call(counts, val)) {
      counts[val] += 1;
    }
  }
  return allowedKeys.map((key) => ({ status: key, count: counts[key] }));
}

async function getAdminAnalytics(organizationId) {
  const now = new Date();
  const [employees, departments, projects, tasks, pendingLeaveRequests] = await Promise.all([
    Employee.find({ organization: organizationId }).select("department employmentStatus"),
    Department.find({ organization: organizationId }).select("_id name").sort({ name: 1 }),
    Project.find({ organization: organizationId }).select("status"),
    Task.find({ organization: organizationId }).select("status dueDate"),
    LeaveRequest.countDocuments({ organization: organizationId, status: "pending" }),
  ]);

  const deptMap = new Map(departments.map((d) => [String(d._id), d.name]));
  const deptCounts = new Map();
  let unassigned = 0;

  let activeEmployees = 0;
  let employeesOnLeave = 0;
  let inactiveEmployees = 0;
  for (const emp of employees) {
    if (emp.employmentStatus === "active") activeEmployees += 1;
    else if (emp.employmentStatus === "on-leave") employeesOnLeave += 1;
    else if (emp.employmentStatus === "inactive") inactiveEmployees += 1;

    if (emp.department && deptMap.has(String(emp.department))) {
      const key = String(emp.department);
      deptCounts.set(key, (deptCounts.get(key) || 0) + 1);
    } else {
      unassigned += 1;
    }
  }

  const departmentDistribution = departments.map((d) => ({
    departmentId: d._id,
    departmentName: d.name,
    count: deptCounts.get(String(d._id)) || 0,
  }));
  if (unassigned > 0) {
    departmentDistribution.push({ departmentId: null, departmentName: "Unassigned", count: unassigned });
  }

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "done").length;
  const overdueTasks = tasks.filter((t) => t.status !== "done" && t.dueDate && new Date(t.dueDate) < now).length;

  return {
    role: "admin",
    totalEmployees: employees.length,
    totalDepartments: departments.length,
    activeEmployees,
    employeesOnLeave,
    inactiveEmployees,
    totalProjects: projects.length,
    activeProjects: projects.filter((p) => p.status === "active").length,
    completedProjects: projects.filter((p) => p.status === "completed").length,
    totalTasks,
    completedTasks,
    taskCompletionRate: totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100),
    overdueTasks,
    pendingLeaveRequests,
    departmentDistribution,
    projectStatusDistribution: countByField(projects, "status", PROJECT_STATUSES),
    taskStatusDistribution: countByField(tasks, "status", TASK_STATUSES),
  };
}

async function getManagerAnalytics(req) {
  const organizationId = req.organization._id;
  const userId = req.user._id;
  const now = new Date();
  const todayStart = leaveService.startOfDay(now);
  const todayEnd = leaveService.endOfDay(now);

  const [managerProfile, assignedProjects] = await Promise.all([
    Employee.findOne({ organization: organizationId, user: userId }).select("_id"),
    Project.find({
      organization: organizationId,
      $or: [{ owner: userId }, { members: userId }],
    }).select("_id name status"),
  ]);

  const directReports = managerProfile
    ? await Employee.find({
        organization: organizationId,
        reportingManagerId: managerProfile._id,
      }).select("_id user fullName employeeId designation employmentStatus")
    : [];

  const directReportUserIds = directReports.map((r) => r.user);
  const projectIds = assignedProjects.map((p) => p._id);

  const [projectTasks, leaveRequestsRequiringReview, approvedLeavesToday] = await Promise.all([
    projectIds.length > 0
      ? Task.find({ organization: organizationId, project: { $in: projectIds } }).select("status dueDate")
      : Promise.resolve([]),
    directReportUserIds.length > 0
      ? LeaveRequest.countDocuments({
          organization: organizationId,
          user: { $in: directReportUserIds },
          status: "pending",
        })
      : Promise.resolve(0),
    directReports.length > 0
      ? LeaveRequest.countDocuments({
          organization: organizationId,
          employee: { $in: directReports.map((d) => d._id) },
          status: "approved",
          startDate: { $lte: todayEnd },
          endDate: { $gte: todayStart },
        })
      : Promise.resolve(0),
  ]);

  const teamWorkload = await Promise.all(
    directReports.map(async (emp) => {
      const openTasks = await leaveService.getEmployeeWorkload(organizationId, emp.user);
      const summary = leaveService.summarizeWorkload(openTasks);
      return {
        employeeId: emp._id,
        businessId: emp.employeeId,
        fullName: emp.fullName,
        designation: emp.designation || "",
        employmentStatus: emp.employmentStatus,
        ...summary,
      };
    })
  );

  const teamOpenTasks = teamWorkload.reduce((sum, w) => sum + w.openTaskCount, 0);
  const teamEstimatedHours = teamWorkload.reduce((sum, w) => sum + w.estimatedHours, 0);
  const pendingTasks = projectTasks.filter((t) => t.status !== "done").length;
  const overdueTasks = projectTasks.filter(
    (t) => t.status !== "done" && t.dueDate && new Date(t.dueDate) < now
  ).length;

  return {
    role: "manager",
    authorizedTeamSize: directReports.length,
    teamOnLeaveToday: approvedLeavesToday,
    teamOpenTasks,
    teamEstimatedHours,
    teamWorkload,
    assignedProjects: assignedProjects.length,
    activeAssignedProjects: assignedProjects.filter((p) => p.status === "active").length,
    completedAssignedProjects: assignedProjects.filter((p) => p.status === "completed").length,
    pendingTasks,
    overdueTasks,
    leaveRequestsRequiringReview,
    projectStatusDistribution: countByField(assignedProjects, "status", PROJECT_STATUSES),
    taskStatusDistribution: countByField(projectTasks, "status", TASK_STATUSES),
  };
}

async function getEmployeeAnalytics(req) {
  const organizationId = req.organization._id;
  const userId = req.user._id;
  const now = new Date();
  const upcomingCutoff = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [tasks, leaves] = await Promise.all([
    Task.find({ organization: organizationId, assignee: userId })
      .populate("project", "name")
      .select("title status priority dueDate project")
      .sort({ dueDate: 1 }),
    LeaveRequest.find({ organization: organizationId, user: userId }).select("status leaveType totalDays"),
  ]);

  const assignedTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "done").length;
  const overdueTasks = tasks.filter(
    (t) => t.status !== "done" && t.dueDate && new Date(t.dueDate) < now
  ).length;
  const upcomingList = tasks
    .filter(
      (t) =>
        t.status !== "done" &&
        t.dueDate &&
        new Date(t.dueDate) >= now &&
        new Date(t.dueDate) <= upcomingCutoff
    )
    .slice(0, 10)
    .map((t) => ({
      _id: t._id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate,
      projectName: t.project?.name || "Project",
      projectId: t.project?._id || t.project,
    }));

  const personalLeaveRequests = {
    total: leaves.length,
    pending: leaves.filter((l) => l.status === "pending").length,
    approved: leaves.filter((l) => l.status === "approved").length,
    rejected: leaves.filter((l) => l.status === "rejected").length,
    cancelled: leaves.filter((l) => l.status === "cancelled").length,
  };

  return {
    role: "member",
    assignedTasks,
    completedTasks,
    inProgressTasks: tasks.filter((t) => t.status === "in-progress").length,
    overdueTasks,
    upcomingDeadlinesCount: upcomingList.length,
    upcomingDeadlines: upcomingList,
    personalTaskProgress: assignedTasks === 0 ? 0 : Math.round((completedTasks / assignedTasks) * 100),
    personalLeaveRequests,
    taskStatusDistribution: countByField(tasks, "status", TASK_STATUSES),
  };
}

async function getAnalytics(req) {
  const role = req.membership.role;
  if (role === "admin") return getAdminAnalytics(req.organization._id);
  if (role === "manager") return getManagerAnalytics(req);
  return getEmployeeAnalytics(req);
}

module.exports = {
  getAnalytics,
  getAdminAnalytics,
  getManagerAnalytics,
  getEmployeeAnalytics,
};
