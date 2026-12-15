const Task = require("../models/Task");
const { assertAccess } = require("./project.controller");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const createTask = async (req, res, next) => {
  try {
    const { projectId } = req.params;
    await assertAccess(req.user, projectId);
    const task = await Task.create({ ...req.body, project: projectId });
    res.status(201).json({ success: true, data: task });
  } catch (error) {
    next(error);
  }
};

const getTasks = async (req, res, next) => {
  try {
    const { projectId } = req.params;
    await assertAccess(req.user, projectId);
    const tasks = await Task.find({ project: projectId })
      .populate("assignee", "name email")
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: tasks });
  } catch (error) {
    next(error);
  }
};

const updateTask = async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return next(createError(404, "Task not found"));
    await assertAccess(req.user, task.project);
    const allowed = ["title", "description", "status", "priority", "assignee", "dueDate"];
    allowed.forEach((field) => {
      if (req.body[field] !== undefined) task[field] = req.body[field];
    });
    await task.save();
    res.status(200).json({ success: true, data: task });
  } catch (error) {
    next(error);
  }
};

const deleteTask = async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return next(createError(404, "Task not found"));
    await assertAccess(req.user, task.project);
    await task.deleteOne();
    res.status(200).json({ success: true, message: "Task deleted" });
  } catch (error) {
    next(error);
  }
};

module.exports = { createTask, getTasks, updateTask, deleteTask };
