const express = require("express");
const invitationController = require("../controllers/invitation.controller");
const {
  validateCreateInvitation,
  validateAcceptInvitation,
} = require("../middleware/validate");
const { protect, optionalAuth } = require("../middleware/auth");
const {
  requireOrgMembership,
  requirePermission,
} = require("../middleware/organization");

const router = express.Router();

// Org-admin invitation management (nested under organizations)
router.post(
  "/organizations/:orgId/invitations",
  protect,
  requireOrgMembership("orgId"),
  requirePermission("org:invitations:manage"),
  validateCreateInvitation,
  invitationController.createInvitation
);

router.get(
  "/organizations/:orgId/invitations",
  protect,
  requireOrgMembership("orgId"),
  requirePermission("org:invitations:manage"),
  invitationController.listInvitations
);

router.delete(
  "/organizations/:orgId/invitations/:id",
  protect,
  requireOrgMembership("orgId"),
  requirePermission("org:invitations:manage"),
  invitationController.revokeInvitation
);

// Public-safe preview (org name + role + expiry only; never secrets)
router.get(
  "/invitations/:token/preview",
  optionalAuth,
  invitationController.previewInvitation
);

// Accept (authenticated; account email must match the invitation email)
router.post(
  "/invitations/accept",
  protect,
  validateAcceptInvitation,
  invitationController.acceptInvitation
);

module.exports = router;
