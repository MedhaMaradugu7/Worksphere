const Task = require("../models/Task");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const sameId = (a, b) => a != null && b != null && String(a) === String(b);
const isComplete = (task) => task.status === "done";
const isOverdue = (task, now = new Date()) =>
  Boolean(task.dueDate) && !isComplete(task) && new Date(task.dueDate) < now;

// Computed server-side (never stored): completed / total tasks.
async function computeProjectProgress(projectId) {
  const [total, completed] = await Promise.all([
    Task.countDocuments({ project: projectId }),
    Task.countDocuments({ project: projectId, status: "done" }),
  ]);
  return {
    totalTasks: total,
    completedTasks: completed,
    progress: total === 0 ? 0 : Math.round((completed / total) * 100),
  };
}

async function attachProgress(projects) {
  const isArray = Array.isArray(projects);
  const list = isArray ? projects : [projects];
  if (list.length === 0) return isArray ? [] : null;

  const projectIds = list.map((p) => p._id);
  const counts = await Task.aggregate([
    { $match: { project: { $in: projectIds } } },
    {
      $group: {
        _id: "$project",
        totalTasks: { $sum: 1 },
        completedTasks: {
          $sum: { $cond: [{ $eq: ["$status", "done"] }, 1, 0] },
        },
      },
    },
  ]);

  const byProject = new Map(counts.map((c) => [String(c._id), c]));
  const enriched = list.map((project) => {
    const plain = typeof project.toObject === "function" ? project.toObject() : { ...project };
    const stat = byProject.get(String(project._id));
    const totalTasks = stat?.totalTasks || 0;
    const completedTasks = stat?.completedTasks || 0;
    const progress = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);
    return { ...plain, totalTasks, completedTasks, progress };
  });
  return isArray ? enriched : enriched[0];
}

/**
 * Validates a prospective dependency list for a task.
 * - duplicates removed, self-dependency rejected
 * - every dependency must exist in the same organization AND same project
 * - adding these edges must not create a cycle: walking upward from each
 *   dependency must never reach the task itself.
 * `taskId` is null when creating a brand-new task (no cycles possible
 * through it yet, but same-project/org membership still enforced).
 */
async function validateDependencies({ organizationId, projectId, taskId, dependencyIds = [], legacy = false }) {
  const unique = [...new Set((dependencyIds || []).map(String))];
  if (taskId && unique.some((id) => sameId(id, taskId))) {
    throw createError(400, "A task cannot depend on itself");
  }
  if (unique.length === 0) return [];

  const orgFilter = legacy
    ? { $or: [{ organization: organizationId }, { organization: null }] }
    : { organization: organizationId };

  const deps = await Task.find({
    _id: { $in: unique },
    project: projectId,
    ...orgFilter,
  })
    .select("_id dependencies")
    .lean();
  if (deps.length !== unique.length) {
    throw createError(400, "Dependencies must be existing tasks in the same project and organization");
  }

  if (taskId) {
    const visited = new Set();
    const stack = unique.slice();
    while (stack.length > 0) {
      const current = stack.pop();
      if (sameId(current, taskId)) {
        throw createError(400, "Dependencies would create a circular dependency");
      }
      if (visited.has(String(current))) continue;
      visited.add(String(current));
      // eslint-disable-next-line no-await-in-loop
      const node = deps.find((d) => sameId(d._id, current)) || (await Task.findById(current).select("dependencies"));
      if (node) stack.push(...(node.dependencies || []).map(String));
    }
  }
  return unique;
}

// Returns the incomplete dependencies of a task (blocking completion).
async function getIncompleteDependencies(task) {
  if (!task.dependencies || task.dependencies.length === 0) return [];
  const deps = await Task.find({ _id: { $in: task.dependencies } }).select("_id title status");
  return deps.filter((dep) => !isComplete(dep));
}

async function assertCanComplete(task) {
  const incomplete = await getIncompleteDependencies(task);
  if (incomplete.length > 0) {
    const err = createError(409, "Task has unresolved dependencies and cannot be completed");
    err.code = "INCOMPLETE_DEPENDENCIES";
    err.incompleteDependencies = incomplete.map((d) => ({ _id: d._id, title: d.title, status: d.status }));
    throw err;
  }
}

function recordStatusChange(task, toStatus, actorId) {
  if (task.status === toStatus) return;
  task.statusHistory = task.statusHistory || [];
  task.statusHistory.push({ from: task.status || null, to: toStatus, actor: actorId, at: new Date() });
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Tasks assigned to a user within the active organization, with project
 * names and overdue/upcoming flags computed server-side.
 */
async function listMyTasks(req, query = {}) {
  const filter = { organization: req.organization._id, assignee: req.user._id };
  if (query.status) filter.status = query.status;
  if (query.projectId) filter.project = query.projectId;
  if (query.overdue === "true") {
    filter.dueDate = { $lt: new Date() };
    filter.status = { $ne: "done", ...(filter.status ? { $eq: filter.status } : {}) };
  }

  let tasks = await Task.find(filter)
    .populate("project", "name status priority")
    .populate("assignee", "name email")
    .sort({ dueDate: 1, createdAt: -1 })
    .lean();

  const search = String(query.search || "").trim();
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    tasks = tasks.filter((t) => regex.test(t.title) || regex.test(t.description || ""));
  }

  const now = new Date();
  const upcomingCutoff = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  return tasks.map((task) => {
    const overdue = isOverdue(task, now);
    return {
      ...task,
      overdue,
      upcoming: Boolean(task.dueDate) && !isComplete(task) && new Date(task.dueDate) <= upcomingCutoff && !overdue,
    };
  });
}

async function getProjectTasksWithFlags(organizationId, projectId, { legacy = false } = {}) {
  const orgFilter = legacy
    ? { $or: [{ organization: organizationId }, { organization: null }] }
    : { organization: organizationId };

  const tasks = await Task.find({ project: projectId, ...orgFilter })
    .populate("assignee", "name email")
    .populate("dependencies", "title status")
    .sort({ createdAt: -1 })
    .lean();
  const now = new Date();
  return tasks.map((task) => ({
    ...task,
    overdue: isOverdue(task, now),
    blockedBy: (task.dependencies || []).filter((d) => d && d.status !== "done"),
  }));
}

module.exports = {
  computeProjectProgress,
  attachProgress,
  validateDependencies,
  getIncompleteDependencies,
  assertCanComplete,
  recordStatusChange,
  listMyTasks,
  getProjectTasksWithFlags,
  isComplete,
  isOverdue,
};
