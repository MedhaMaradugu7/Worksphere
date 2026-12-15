const Project = require("../models/Project");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const scopeQuery = (user) =>
  user.role === "admin"
    ? {}
    : { $or: [{ owner: user._id }, { members: user._id }] };

const assertAccess = async (user, projectId) => {
  const project = await Project.findById(projectId);
  if (!project) throw createError(404, "Project not found");
  const allowed =
    user.role === "admin" ||
    project.owner.toString() === user._id.toString() ||
    project.members.some((m) => m.toString() === user._id.toString());
  if (!allowed) throw createError(403, "Not authorized for this project");
  return project;
};

const createProject = async (req, res, next) => {
  try {
    const project = await Project.create({
      ...req.body,
      owner: req.user._id,
      members: req.body.members || [],
    });
    res.status(201).json({ success: true, data: project });
  } catch (error) {
    next(error);
  }
};

const getProjects = async (req, res, next) => {
  try {
    const projects = await Project.find(scopeQuery(req.user))
      .populate("owner", "name email")
      .populate("members", "name email")
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: projects });
  } catch (error) {
    next(error);
  }
};

const getProject = async (req, res, next) => {
  try {
    const project = await assertAccess(req.user, req.params.id);
    const populated = await project.populate([
      { path: "owner", select: "name email" },
      { path: "members", select: "name email" },
    ]);
    res.status(200).json({ success: true, data: populated });
  } catch (error) {
    next(error);
  }
};

const updateProject = async (req, res, next) => {
  try {
    const project = await assertAccess(req.user, req.params.id);
    const allowed = ["name", "description", "status", "members", "startDate", "endDate"];
    allowed.forEach((field) => {
      if (req.body[field] !== undefined) project[field] = req.body[field];
    });
    await project.save();
    res.status(200).json({ success: true, data: project });
  } catch (error) {
    next(error);
  }
};

const deleteProject = async (req, res, next) => {
  try {
    const project = await assertAccess(req.user, req.params.id);
    await project.deleteOne();
    res.status(200).json({ success: true, message: "Project deleted" });
  } catch (error) {
    next(error);
  }
};

module.exports = { createProject, getProjects, getProject, updateProject, deleteProject, assertAccess };
