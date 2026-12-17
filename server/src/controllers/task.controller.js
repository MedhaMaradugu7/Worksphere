const Task = require("../models/Task");
const { assertProjectAccess, assertUsersInOrg } = require("./project.controller");
const { hasPermission } = require("../utils/permissions");
const taskService = require("../services/taskService");
const coordinationService = require("../services/coordinationService");
const notificationService = require("../services/notificationService");
const auditService = require("../services/auditService");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const loadTaskForOrg = async (organizationId, taskId) => {
  const scoped = await Task.findOne({ _id: taskId, organization: organizationId });
  if (scoped) return { task: scoped, legacy: false };
  const legacy = await Task.findOne({ _id: taskId, organization: null });
  return legacy ? { task: legacy, legacy: true } : { task: null, legacy: false };
};

const createTask = async (req, res, next) => {
  try {
    if (!hasPermission(req.membership.role, "task:create")) {
      return next(createError(403, "Forbidden: insufficient permissions"));
    }

    const { projectId } = req.params;
    const { project, legacy } = await assertProjectAccess(req, projectId);
    const { confirmConflicts, ...taskInput } = req.body;

    if (taskInput.assignee && !hasPermission(req.membership.role, "task:assign")) {
      return next(createError(403, "Forbidden: insufficient permissions"));
    }

    const preChecks = [
      taskService.validateDependencies({
        organizationId: req.organization._id,
        projectId: project._id,
        taskId: null,
        dependencyIds: taskInput.dependencies || [],
        legacy,
      }),
    ];
    if (taskInput.assignee) {
      preChecks.push(
        assertUsersInOrg(req.organization._id, [taskInput.assignee], "assignees"),
        coordinationService.assertAssignable(req, {
          userId: taskInput.assignee,
          taskStart: taskInput.startDate,
          taskDue: taskInput.dueDate,
          confirmConflicts: Boolean(confirmConflicts),
        })
      );
    }

    const [dependencies] = await Promise.all(preChecks);

    const task = await Task.create({
      ...taskInput,
      dependencies,
      project: project._id,
      organization: legacy ? null : req.organization._id, // server-set from resolved org
      createdBy: req.user._id,
      statusHistory: [{ from: null, to: taskInput.status || "todo", actor: req.user._id, at: new Date() }],
    });

    const postTasks = [
      auditService.recordAudit({
        organizationId: req.organization._id,
        actor: req.user,
        action: "task.created",
        entityType: "task",
        entityId: task._id,
        summary: `Created task "${task.title}" in project "${project.name}"`,
        metadata: { projectId: String(project._id), priority: task.priority, assignee: task.assignee ? String(task.assignee) : null },
        req,
      }),
    ];
    if (task.assignee) {
      postTasks.push(
        notificationService.notifySafe({
          organizationId: req.organization._id,
          recipientId: task.assignee,
          actorId: req.user._id,
          type: "task_assigned",
          title: "New task assigned",
          message: `${req.user.name} assigned "${task.title}" to you in ${project.name}.`,
          entityType: "task",
          entityId: task._id,
          link: `/projects/${project._id}`,
        })
      );
    }
    await Promise.all(postTasks);

    return res.status(201).json({ success: true, data: task });
  } catch (error) {
    return next(error);
  }
};

const getTasks = async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { project, legacy } = await assertProjectAccess(req, projectId);

    // Phase 4: tasks carry overdue flags + blocked-by incomplete deps.
    const data = await taskService.getProjectTasksWithFlags(req.organization._id, project._id, { legacy });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

const getMyTasks = async (req, res, next) => {
  try {
    const data = await taskService.listMyTasks(req, req.query);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

const addTaskComment = async (req, res, next) => {
  try {
    const { task } = await loadTaskForOrg(req.organization._id, req.params.id);
    if (!task) return next(createError(404, "Task not found"));

    const isAssignee = task.assignee && String(task.assignee) === String(req.user._id);
    let project = null;
    try {
      const access = await assertProjectAccess(req, task.project);
      project = access.project;
    } catch {
      project = null;
    }

    if (!isAssignee && !project) {
      return next(createError(404, "Task not found"));
    }

    task.comments = task.comments || [];
    task.comments.push({ author: req.user._id, body: req.body.body });
    await task.save();

    const populated = await task.populate([
      { path: "assignee", select: "name email" },
      { path: "comments.author", select: "name email" },
    ]);

    const recipients = [task.assignee?._id || task.assignee, project?.owner].filter(Boolean);
    await notificationService.notifyManySafe(recipients, (recipientId) => ({
      organizationId: req.organization._id,
      recipientId,
      actorId: req.user._id,
      type: "task_commented",
      title: "New comment on task",
      message: `${req.user.name} commented on "${task.title}": ${req.body.body.slice(0, 120)}`,
      entityType: "task",
      entityId: task._id,
      link: `/projects/${task.project}`,
    }));

    await auditService.recordAudit({
      organizationId: req.organization._id,
      actor: req.user,
      action: "task.commented",
      entityType: "task",
      entityId: task._id,
      summary: `Commented on task "${task.title}"`,
      metadata: { projectId: String(task.project) },
      req,
    });

    return res.status(201).json({ success: true, data: populated });
  } catch (error) {
    return next(error);
  }
};

const updateTask = async (req, res, next) => {
  try {
    const { task, legacy } = await loadTaskForOrg(req.organization._id, req.params.id);
    if (!task) return next(createError(404, "Task not found"));

    const isAssignee = task.assignee && String(task.assignee) === String(req.user._id);
    const role = req.membership.role;
    const previousStatus = task.status;
    const previousAssignee = task.assignee ? String(task.assignee) : null;

    // Employees (member role) are authorized on tasks assigned to them
    // by virtue of the assignment itself — even if they are not project
    // members. The matrix grants them status-only updates there.
    if (role === "member" && isAssignee) {
      const keys = Object.keys(req.body);
      if (keys.length !== 1 || keys[0] !== "status") {
        return next(createError(403, "Forbidden: insufficient permissions"));
      }
      if (req.body.status === "done") await taskService.assertCanComplete(task);
      taskService.recordStatusChange(task, req.body.status, req.user._id);
      task.status = req.body.status;
      await task.save();

      if (previousStatus !== task.status && task.createdBy) {
        await notificationService.notifySafe({
          organizationId: req.organization._id,
          recipientId: task.createdBy,
          actorId: req.user._id,
          type: "task_status_changed",
          title: "Task status updated",
          message: `${req.user.name} moved "${task.title}" from ${previousStatus} to ${task.status}.`,
          entityType: "task",
          entityId: task._id,
          link: `/projects/${task.project}`,
        });
      }

      await auditService.recordAudit({
        organizationId: req.organization._id,
        actor: req.user,
        action: "task.updated",
        entityType: "task",
        entityId: task._id,
        summary: `Updated task "${task.title}" status (${previousStatus} -> ${task.status})`,
        metadata: { from: previousStatus, to: task.status },
        req,
      });

      return res.status(200).json({ success: true, data: task });
    }

    const { project, legacy: projectLegacy } = await assertProjectAccess(req, task.project);
    const isLegacyScope = legacy || projectLegacy;

    if (isLegacyScope) {
      const projectOwner = String(project.owner) === String(req.user._id);
      if (!projectOwner && !isAssignee) {
        return next(createError(404, "Task not found"));
      }
      if (!isAssignee && !projectOwner) {
        return next(createError(403, "Forbidden: insufficient permissions"));
      }
    }

    if (role === "member") {
      return next(createError(403, "Forbidden: insufficient permissions"));
    }

    if (!hasPermission(role, "task:update")) {
      return next(createError(403, "Forbidden: insufficient permissions"));
    }

    const {
      title,
      description,
      status,
      priority,
      assignee,
      startDate,
      dueDate,
      estimatedHours,
      dependencies,
      confirmConflicts,
    } = req.body;

    if (assignee !== undefined && assignee !== null && !hasPermission(role, "task:assign")) {
      return next(createError(403, "Forbidden: insufficient permissions"));
    }

    const assigneeChecks = [];
    if (assignee !== undefined && assignee !== null) {
      assigneeChecks.push(assertUsersInOrg(req.organization._id, [assignee], "assignees"));
      const assigneeChanged = String(assignee) !== String(previousAssignee || "");
      const scheduleChanged = startDate !== undefined || dueDate !== undefined;
      if (assigneeChanged || scheduleChanged) {
        assigneeChecks.push(
          coordinationService.assertAssignable(req, {
            userId: assignee,
            taskStart: startDate !== undefined ? startDate : task.startDate,
            taskDue: dueDate !== undefined ? dueDate : task.dueDate,
            excludeTaskId: task._id,
            confirmConflicts: Boolean(confirmConflicts),
          })
        );
      }
    }

    const depCheck =
      dependencies !== undefined
        ? taskService.validateDependencies({
            organizationId: req.organization._id,
            projectId: task.project,
            taskId: task._id,
            dependencyIds: dependencies,
            legacy: isLegacyScope,
          })
        : Promise.resolve(null);

    const [validatedDeps] = await Promise.all([depCheck, ...assigneeChecks]);
    if (dependencies !== undefined) {
      task.dependencies = validatedDeps;
    }

    if (status === "done") {
      await taskService.assertCanComplete(task);
    }

    if (title !== undefined) task.title = title;
    if (description !== undefined) task.description = description;
    if (priority !== undefined) task.priority = priority;
    if (assignee !== undefined) task.assignee = assignee;
    if (startDate !== undefined) task.startDate = startDate;
    if (dueDate !== undefined) task.dueDate = dueDate;
    if (estimatedHours !== undefined) task.estimatedHours = estimatedHours;
    if (status !== undefined) {
      taskService.recordStatusChange(task, status, req.user._id);
      task.status = status;
    }

    await task.save();

    const postTasks = [
      auditService.recordAudit({
        organizationId: req.organization._id,
        actor: req.user,
        action: "task.updated",
        entityType: "task",
        entityId: task._id,
        summary: `Updated task "${task.title}"`,
        metadata: {
          changedFields: Object.keys(req.body).filter((k) => k !== "confirmConflicts"),
          status: task.status,
        },
        req,
      }),
    ];

    if (task.assignee && String(task.assignee) !== String(previousAssignee || "")) {
      postTasks.push(
        notificationService.notifySafe({
          organizationId: req.organization._id,
          recipientId: task.assignee,
          actorId: req.user._id,
          type: "task_assigned",
          title: "Task assigned to you",
          message: `${req.user.name} assigned "${task.title}" to you.`,
          entityType: "task",
          entityId: task._id,
          link: `/projects/${task.project}`,
        })
      );
    }

    if (status !== undefined && previousStatus !== task.status) {
      const recipients = [task.assignee, project?.owner].filter(Boolean);
      postTasks.push(
        notificationService.notifyManySafe(recipients, (recipientId) => ({
          organizationId: req.organization._id,
          recipientId,
          actorId: req.user._id,
          type: "task_status_changed",
          title: "Task status updated",
          message: `${req.user.name} moved "${task.title}" from ${previousStatus} to ${task.status}.`,
          entityType: "task",
          entityId: task._id,
          link: `/projects/${task.project}`,
        }))
      );
    }

    await Promise.all(postTasks);

    return res.status(200).json({ success: true, data: task });
  } catch (error) {
    return next(error);
  }
};

const deleteTask = async (req, res, next) => {
  try {
    const { task } = await loadTaskForOrg(req.organization._id, req.params.id);
    if (!task) return next(createError(404, "Task not found"));

    await assertProjectAccess(req, task.project);

    if (!hasPermission(req.membership.role, "task:delete")) {
      return next(createError(403, "Forbidden: insufficient permissions"));
    }

    // Clean up any dependent tasks that referenced this task.
    await Task.updateMany(
      { project: task.project, dependencies: task._id },
      { $pull: { dependencies: task._id } }
    );

    const deletedTitle = task.title;
    const deletedId = task._id;
    const projectId = task.project;
    await task.deleteOne();

    await auditService.recordAudit({
      organizationId: req.organization._id,
      actor: req.user,
      action: "task.deleted",
      entityType: "task",
      entityId: deletedId,
      summary: `Deleted task "${deletedTitle}"`,
      metadata: { projectId: String(projectId) },
      req,
    });

    return res.status(200).json({ success: true, message: "Task deleted" });
  } catch (error) {
    return next(error);
  }
};

module.exports = { createTask, getTasks, updateTask, deleteTask, getMyTasks, addTaskComment };
