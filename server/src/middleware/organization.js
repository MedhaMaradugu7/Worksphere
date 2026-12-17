const OrganizationMembership = require("../models/OrganizationMembership");
const Organization = require("../models/Organization");
const { hasPermission } = require("../utils/permissions");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/**
 * Resolve the caller's active organization WITHOUT trusting the client.
 *
 * Order:
 *  1. X-Organization-Id header, IF the user holds an active membership
 *     in that organization (membership is re-verified here).
 *  2. User.activeOrganizationId, if still an active membership.
 *  3. The user's single/first active membership (deterministic sort).
 *
 * Attaches: req.organization, req.membership (with .role), req.orgRole.
 * When the user has no membership at all: req.organization = null.
 * This middleware never rejects by itself; REQUIRE guards below do.
 */
const resolveActiveOrg = async (req, res, next) => {
  try {
    if (!req.user) {
      req.organization = null;
      req.membership = null;
      req.orgRole = null;
      return next();
    }

    const headerOrgId = req.headers["x-organization-id"];
    let membership = null;

    if (headerOrgId) {
      membership = await OrganizationMembership.findOne({
        user: req.user._id,
        organization: headerOrgId,
        status: "active",
      }).populate("organization");
    }

    if (!membership && req.user.activeOrganizationId) {
      membership = await OrganizationMembership.findOne({
        user: req.user._id,
        organization: req.user.activeOrganizationId,
        status: "active",
      }).populate("organization");
    }

    if (!membership) {
      membership = await OrganizationMembership.findOne({
        user: req.user._id,
        status: "active",
      })
        .sort({ createdAt: 1 })
        .populate("organization");
    }

    if (!membership) {
      req.organization = null;
      req.membership = null;
      req.orgRole = null;
      return next();
    }

    const organization = membership.organization;
    if (!organization || organization.status !== "active") {
      req.organization = null;
      req.membership = null;
      req.orgRole = null;
      return next();
    }

    req.organization = organization;
    req.membership = membership;
    req.orgRole = membership.role;
    next();
  } catch (error) {
    next(error);
  }
};

// Require an active organization (403 NO_ACTIVE_ORGANIZATION otherwise).
const requireOrganization = (req, res, next) => {
  if (!req.organization) {
    const err = createError(403, "No active organization. Create or join an organization first.");
    err.code = "NO_ACTIVE_ORGANIZATION";
    return next(err);
  }
  next();
};

// Require membership in the organization identified by a route param
// (default :orgId). Non-members get 404 so org existence is not leaked.
const requireOrgMembership = (param = "orgId") => async (req, res, next) => {
  try {
    const orgId = req.params[param];
    const membership = await OrganizationMembership.findActive(req.user._id, orgId);
    if (!membership) {
      return next(createError(404, "Organization not found"));
    }
    const organization = await Organization.findById(orgId);
    if (!organization || organization.status !== "active") {
      return next(createError(404, "Organization not found"));
    }
    req.organization = organization;
    req.membership = membership;
    req.orgRole = membership.role;
    next();
  } catch (error) {
    next(error);
  }
};

// Require a specific permission for the resolved membership role.
const requirePermission = (permission) => (req, res, next) => {
  if (!req.membership) {
    const err = createError(403, "No active organization. Create or join an organization first.");
    err.code = "NO_ACTIVE_ORGANIZATION";
    return next(err);
  }
  if (!hasPermission(req.membership.role, permission)) {
    return next(createError(403, "Forbidden: insufficient permissions"));
  }
  next();
};

// Require one of the given org roles (after requireOrgMembership).
const requireOrgRole = (...roles) => (req, res, next) => {
  if (!req.membership || !roles.includes(req.membership.role)) {
    return next(createError(403, "Forbidden: insufficient permissions"));
  }
  next();
};

module.exports = {
  resolveActiveOrg,
  requireOrganization,
  requireOrgMembership,
  requirePermission,
  requireOrgRole,
};
