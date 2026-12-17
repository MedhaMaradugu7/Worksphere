const Organization = require("../models/Organization");
const OrganizationMembership = require("../models/OrganizationMembership");
const Project = require("../models/Project");
const Task = require("../models/Task");
const { roleLabel } = require("../utils/permissions");
const auditService = require("../services/auditService");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const orgView = (org, role) => ({
  _id: org._id,
  name: org.name,
  slug: org.slug,
  status: org.status,
  createdBy: org.createdBy,
  createdAt: org.createdAt,
  updatedAt: org.updatedAt,
  ...(role ? { role, roleLabel: roleLabel(role) } : {}),
});

const setActiveOrganization = async (user, organizationId) => {
  user.activeOrganizationId = organizationId;
  await user.save({ validateBeforeSave: false });
};

// ---- Organizations -------------------------------------------------------

const listMyOrganizations = async (req, res, next) => {
  try {
    const memberships = await OrganizationMembership.find({
      user: req.user._id,
      status: "active",
    }).sort({ createdAt: 1 });

    const orgs = await Organization.find({
      _id: { $in: memberships.map((m) => m.organization) },
      status: "active",
    });
    const byId = new Map(orgs.map((o) => [String(o._id), o]));

    const data = memberships
      .filter((m) => byId.has(String(m.organization)))
      .map((m) => orgView(byId.get(String(m.organization)), m.role));

    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const createOrganization = async (req, res, next) => {
  try {
    const { name } = req.body;
    const slug = await Organization.generateUniqueSlug(name);
    const organization = await Organization.create({
      name,
      slug,
      createdBy: req.user._id,
    });

    // Creator automatically becomes the organization administrator.
    await OrganizationMembership.create({
      user: req.user._id,
      organization: organization._id,
      role: "admin",
      status: "active",
    });

    await setActiveOrganization(req.user, organization._id);

    await auditService.recordAudit({
      organizationId: organization._id,
      actor: req.user,
      action: "organization.created",
      entityType: "organization",
      entityId: organization._id,
      summary: `Created organization "${organization.name}"`,
      req,
    });

    res.status(201).json({ success: true, data: orgView(organization, "admin") });
  } catch (error) {
    next(error);
  }
};

const getOrganization = async (req, res, next) => {
  try {
    // req.organization / req.membership populated by requireOrgMembership.
    res.status(200).json({
      success: true,
      data: orgView(req.organization, req.membership.role),
    });
  } catch (error) {
    next(error);
  }
};

const updateOrganization = async (req, res, next) => {
  try {
    const { name, status } = req.body;
    const organization = req.organization;

    if (name !== undefined) organization.name = name;
    if (status !== undefined) organization.status = status;
    // Slug is intentionally NOT regenerated on rename (stable URLs);
    // it is derived once at creation.
    await organization.save();

    await auditService.recordAudit({
      organizationId: organization._id,
      actor: req.user,
      action: "organization.updated",
      entityType: "organization",
      entityId: organization._id,
      summary: `Updated organization "${organization.name}"`,
      metadata: { changedFields: Object.keys(req.body), status: organization.status },
      req,
    });

    res.status(200).json({
      success: true,
      data: orgView(organization, req.membership.role),
    });
  } catch (error) {
    next(error);
  }
};

const switchOrganization = async (req, res, next) => {
  try {
    const { organizationId } = req.body;
    const membership = await OrganizationMembership.findActive(req.user._id, organizationId);
    if (!membership) {
      return next(createError(403, "You are not a member of this organization"));
    }
    const organization = await Organization.findById(organizationId);
    if (!organization || organization.status !== "active") {
      return next(createError(404, "Organization not found"));
    }

    await setActiveOrganization(req.user, organization._id);

    return res.status(200).json({
      success: true,
      data: orgView(organization, membership.role),
    });
  } catch (error) {
    return next(error);
  }
};

// ---- Members -------------------------------------------------------------

const listMembers = async (req, res, next) => {
  try {
    const memberships = await OrganizationMembership.find({
      organization: req.organization._id,
    })
      .populate("user", "name email")
      .sort({ createdAt: 1 });

    const data = memberships.map((m) => ({
      _id: m._id,
      user: m.user
        ? { _id: m.user._id, name: m.user.name, email: m.user.email }
        : null,
      role: m.role,
      roleLabel: roleLabel(m.role),
      status: m.status,
      createdAt: m.createdAt,
    }));

    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const assertNotLastAdmin = async (organizationId, currentMembership) => {
  if (currentMembership.role !== "admin" || currentMembership.status !== "active") {
    return;
  }
  const adminCount = await OrganizationMembership.countActiveAdmins(organizationId);
  if (adminCount <= 1) {
    throw createError(409, "Cannot remove or demote the last organization administrator");
  }
};

const updateMemberRole = async (req, res, next) => {
  try {
    const membership = await OrganizationMembership.findOne({
      organization: req.organization._id,
      user: req.params.userId,
    });
    if (!membership) return next(createError(404, "Member not found"));

    const { role } = req.body;

    const previousRole = membership.role;
    if (role !== membership.role) {
      await assertNotLastAdmin(req.organization._id, membership);
    }

    membership.role = role;
    await membership.save();

    const populated = await membership.populate("user", "name email");

    await auditService.recordAudit({
      organizationId: req.organization._id,
      actor: req.user,
      action: "member.role_updated",
      entityType: "membership",
      entityId: membership._id,
      summary: `Changed role for ${populated.user?.email || req.params.userId} (${previousRole} -> ${role})`,
      metadata: { targetUserId: String(req.params.userId), from: previousRole, to: role },
      req,
    });

    return res.status(200).json({
      success: true,
      data: {
        _id: populated._id,
        user: populated.user
          ? { _id: populated.user._id, name: populated.user.name, email: populated.user.email }
          : null,
        role: populated.role,
        roleLabel: roleLabel(populated.role),
        status: populated.status,
      },
    });
  } catch (error) {
    return next(error);
  }
};

const removeMember = async (req, res, next) => {
  try {
    const membership = await OrganizationMembership.findOne({
      organization: req.organization._id,
      user: req.params.userId,
    });
    if (!membership) return next(createError(404, "Member not found"));

    await assertNotLastAdmin(req.organization._id, membership);

    const userId = membership.user;

    // Same-org hygiene: strip the user from this org's projects and
    // unassign their tasks in this org. Other organizations untouched.
    await Project.updateMany(
      { organization: req.organization._id },
      { $pull: { members: userId } }
    );
    await Task.updateMany(
      { organization: req.organization._id, assignee: userId },
      { $unset: { assignee: "" } }
    );

    // If the removed user had this org active, clear their pointer.
    const removedUser = await require("../models/User").findById(userId);
    if (
      removedUser &&
      String(removedUser.activeOrganizationId || "") === String(req.organization._id)
    ) {
      removedUser.activeOrganizationId = null;
      await removedUser.save({ validateBeforeSave: false });
    }

    await membership.deleteOne();

    await auditService.recordAudit({
      organizationId: req.organization._id,
      actor: req.user,
      action: "member.removed",
      entityType: "membership",
      entityId: membership._id,
      summary: `Removed member ${removedUser?.email || userId} from organization`,
      metadata: { targetUserId: String(userId) },
      req,
    });

    return res.status(200).json({ success: true, message: "Member removed" });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  listMyOrganizations,
  createOrganization,
  getOrganization,
  updateOrganization,
  switchOrganization,
  listMembers,
  updateMemberRole,
  removeMember,
  orgView,
};
