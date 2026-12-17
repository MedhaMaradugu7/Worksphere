const Project = require("../models/Project");
const OrganizationMembership = require("../models/OrganizationMembership");
const Employee = require("../models/Employee");
const Task = require("../models/Task");
const { hasPermission } = require("../utils/permissions");
const taskService = require("../services/taskService");
const auditService = require("../services/auditService");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/**
 * Authorization model (Phase 2, extended Phase 4), enforced on EVERY
 * project endpoint:
 *
 *   1. Organization match — active org (server-resolved) must equal the
 *      project's organization. Cross-org IDs behave as "not found".
 *   2. Project access — org admin, project owner, or project member.
 *   3. Role permission — from utils/permissions.js matrix.
 *
 * Legacy projects with no organization (pre-migration Atlas data) are
 * visible only to their owner, and only until migrated. They never
 * leak across users or organizations.
 *
 * Phase 4 additions: priority + cancelled status, computed progress
 * (completed/total tasks, attached server-side), search/filtering on
 * the list endpoint, and member population enriched with same-org
 * employee designation/department where a profile exists.
 */

const isProjectMember = (project, userId) =>
  project.members.some((m) => String(m) === String(userId));

const isProjectOwner = (project, userId) => String(project.owner) === String(userId);

// Every user ID written to members/assignee must belong to the org.
const assertUsersInOrg = async (organizationId, userIds, fieldLabel = "users") => {
  const unique = [...new Set(userIds.filter(Boolean).map(String))];
  if (unique.length === 0) return;
  const found = await OrganizationMembership.find({
    organization: organizationId,
    user: { $in: unique },
    status: "active",
  }).select("user");
  const foundIds = new Set(found.map((m) => String(m.user)));
  const missing = unique.filter((id) => !foundIds.has(id));
  if (missing.length > 0) {
    throw createError(400, `One or more ${fieldLabel} do not belong to this organization`);
  }
};

const loadProjectForOrg = async (organizationId, projectId) => {
  const project = await Project.findOne({
    _id: projectId,
    $or: [{ organization: organizationId }, { organization: null }],
  });
  if (!project) return { project: null, legacy: false };
  return { project, legacy: !project.organization };
};

const assertProjectAccess = async (req, projectId) => {
  const { project, legacy } = await loadProjectForOrg(req.organization._id, projectId);
  if (!project) throw createError(404, "Project not found");

  const role = req.membership.role;
  const isAdmin = role === "admin";
  const owner = isProjectOwner(project, req.user._id);
  const member = isProjectMember(project, req.user._id);

  if (legacy) {
    // Un-migrated legacy projects: owner-only visibility.
    if (!owner) throw createError(404, "Project not found");
  } else if (!isAdmin && !owner && !member) {
    throw createError(404, "Project not found");
  }

  return { project, legacy, isAdmin, owner, member };
};

const findScopedProject = async (req, projectId) => {
  const { project } = await assertProjectAccess(req, projectId);
  return project;
};

// Enrich populated members with same-org employee profile fields
// (designation/department) where a profile exists. Org-scoped join.
const enrichMembers = async (organizationId, plainProject) => {
  const memberIds = (plainProject.members || []).map((m) => (m && m._id ? String(m._id) : String(m)));
  if (memberIds.length === 0 || !organizationId) return plainProject;
  const profiles = await Employee.find({
    organization: organizationId,
    user: { $in: memberIds },
  })
    .select("user employeeId designation department employmentStatus")
    .populate("department", "name");
  const byUser = new Map(profiles.map((p) => [String(p.user), p]));
  plainProject.members = (plainProject.members || []).map((m) => {
    const id = m && m._id ? String(m._id) : String(m);
    const profile = byUser.get(id);
    if (!profile || typeof m !== "object") return m;
    return {
      ...m,
      employeeId: profile.employeeId,
      designation: profile.designation || "",
      department: profile.department || null,
      employmentStatus: profile.employmentStatus,
    };
  });
  return plainProject;
};

const presentProject = async (project, organizationId) => {
  const enriched = await taskService.attachProgress(project);
  const plain = typeof enriched.toObject === "function" ? enriched.toObject() : enriched;
  return enrichMembers(organizationId, plain);
};

const createProject = async (req, res, next) => {
  try {
    if (!hasPermission(req.membership.role, "project:create")) {
      return next(createError(403, "Forbidden: insufficient permissions"));
    }

    const { members = [], ...rest } = req.body;
    await assertUsersInOrg(req.organization._id, members, "members");

    const project = await Project.create({
      ...rest,
      organization: req.organization._id, // server-set, never from body
      owner: req.user._id,
      members,
    });

    const populated = await project.populate([
      { path: "owner", select: "name email" },
      { path: "members", select: "name email" },
    ]);
    const data = await presentProject(populated, req.organization._id);

    await auditService.recordAudit({
      organizationId: req.organization._id,
      actor: req.user,
      action: "project.created",
      entityType: "project",
      entityId: project._id,
      summary: `Created project "${project.name}"`,
      metadata: { priority: project.priority, status: project.status },
      req,
    });

    return res.status(201).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

const getProjects = async (req, res, next) => {
  try {
    const orgScope = { organization: req.organization._id };
    let query;

    if (req.membership.role === "admin") {
      query = { ...orgScope };
    } else {
      query = {
        ...orgScope,
        $or: [{ owner: req.user._id }, { members: req.user._id }],
      };
    }

    // Phase 4 search/filters (applied after the authorization scope so
    // filtering can never widen visibility).
    const search = String(req.query.search || "").trim();
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      query = { ...query, $and: [query.$or ? { $or: query.$or } : {}, { $or: [{ name: regex }, { description: regex }] }] };
      delete query.$or;
    }
    if (req.query.status) query.status = req.query.status;
    if (req.query.priority) query.priority = req.query.priority;
    if (req.query.owner) query.owner = req.query.owner;

    const [projects, legacyProjects] = await Promise.all([
      Project.find(query)
        .populate("owner", "name email")
        .populate("members", "name email")
        .sort({ createdAt: -1 }),
      // Legacy (un-migrated) projects owned by the caller, shown only to
      // them so pre-migration data is not silently lost from view.
      Project.find({
        organization: null,
        owner: req.user._id,
      })
        .populate("owner", "name email")
        .populate("members", "name email")
        .sort({ createdAt: -1 }),
    ]);

    const all = [...projects, ...legacyProjects];
    const withProgress = await taskService.attachProgress(all);
    const data = await Promise.all(
      withProgress.map((p) =>
        enrichMembers(req.organization._id, typeof p.toObject === "function" ? p.toObject() : p)
      )
    );
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

const getProject = async (req, res, next) => {
  try {
    const { project } = await assertProjectAccess(req, req.params.id);
    const populated = await project.populate([
      { path: "owner", select: "name email" },
      { path: "members", select: "name email" },
    ]);
    const data = await presentProject(populated, req.organization._id);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

const updateProject = async (req, res, next) => {
  try {
    const { project, owner, member, isAdmin } = await assertProjectAccess(req, req.params.id);

    if (!hasPermission(req.membership.role, "project:update")) {
      return next(createError(403, "Forbidden: insufficient permissions"));
    }
    if (!isAdmin && !owner && !member) {
      return next(createError(404, "Project not found"));
    }
    // Employees (member role) can never update projects.
    if (req.membership.role === "member") {
      return next(createError(403, "Forbidden: insufficient permissions"));
    }

    const { name, description, status, priority, members, startDate, endDate } = req.body;

    if (members !== undefined) {
      if (!hasPermission(req.membership.role, "project:members:manage")) {
        return next(createError(403, "Forbidden: insufficient permissions"));
      }
      await assertUsersInOrg(req.organization._id, members, "members");
      project.members = members;
    }
    if (name !== undefined) project.name = name;
    if (description !== undefined) project.description = description;
    if (status !== undefined) project.status = status;
    if (priority !== undefined) project.priority = priority;
    if (startDate !== undefined) project.startDate = startDate;
    if (endDate !== undefined) project.endDate = endDate;

    await project.save();
    const populated = await project.populate([
      { path: "owner", select: "name email" },
      { path: "members", select: "name email" },
    ]);
    const data = await presentProject(populated, req.organization._id);

    await auditService.recordAudit({
      organizationId: req.organization._id,
      actor: req.user,
      action: "project.updated",
      entityType: "project",
      entityId: project._id,
      summary: `Updated project "${project.name}"`,
      metadata: { changedFields: Object.keys(req.body), status: project.status },
      req,
    });

    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

const deleteProject = async (req, res, next) => {
  try {
    // Permission gate first for same-org callers: Employees (member
    // role) can never delete projects, so they get a clear 403 rather
    // than a misleading 404. Cross-org callers have a different active
    // org and fall through to the access check -> 404 (no leak).
    if (!hasPermission(req.membership.role, "project:delete")) {
      return next(createError(403, "Forbidden: insufficient permissions"));
    }

    const { project, owner, isAdmin } = await assertProjectAccess(req, req.params.id);

    // Deletion: org admin any project; manager only projects they own.
    if (!isAdmin && !owner) {
      return next(createError(403, "Forbidden: insufficient permissions"));
    }

    const deletedName = project.name;
    const deletedId = project._id;
    await Task.deleteMany({ project: project._id });
    await project.deleteOne();

    await auditService.recordAudit({
      organizationId: req.organization._id,
      actor: req.user,
      action: "project.deleted",
      entityType: "project",
      entityId: deletedId,
      summary: `Deleted project "${deletedName}"`,
      req,
    });

    return res.status(200).json({ success: true, message: "Project deleted" });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createProject,
  getProjects,
  getProject,
  updateProject,
  deleteProject,
  // shared with task controller
  assertProjectAccess,
  assertUsersInOrg,
  findScopedProject,
  loadProjectForOrg,
};
