const express = require("express");
const organizationController = require("../controllers/organization.controller");
const {
  validateCreateOrganization,
  validateUpdateOrganization,
  validateSwitchOrganization,
  validateUpdateMemberRole,
} = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const {
  resolveActiveOrg,
  requireOrgMembership,
  requirePermission,
} = require("../middleware/organization");

const router = express.Router();

router.use(protect);

// User-scoped (no specific org required)
router.get("/", organizationController.listMyOrganizations);
router.post("/", validateCreateOrganization, organizationController.createOrganization);
router.post("/switch", validateSwitchOrganization, organizationController.switchOrganization);

// Org-scoped: :orgId param routes require membership in THAT org.
router.get(
  "/:orgId",
  requireOrgMembership("orgId"),
  organizationController.getOrganization
);

router.patch(
  "/:orgId",
  requireOrgMembership("orgId"),
  requirePermission("org:update"),
  validateUpdateOrganization,
  organizationController.updateOrganization
);

router.get(
  "/:orgId/members",
  requireOrgMembership("orgId"),
  requirePermission("org:view"),
  organizationController.listMembers
);

router.patch(
  "/:orgId/members/:userId",
  requireOrgMembership("orgId"),
  requirePermission("org:members:manage"),
  validateUpdateMemberRole,
  organizationController.updateMemberRole
);

router.delete(
  "/:orgId/members/:userId",
  requireOrgMembership("orgId"),
  requirePermission("org:members:manage"),
  organizationController.removeMember
);

// Keep resolveActiveOrg available for downstream handlers that rely on it.
router.use(resolveActiveOrg);

module.exports = router;
