const express = require("express");
const leaveController = require("../controllers/leave.controller");
const {
  validateCreateLeaveRequest,
  validateReviewLeaveRequest,
  validateCancelLeaveRequest,
  validateListLeavesQuery,
} = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const {
  resolveActiveOrg,
  requireOrganization,
  requirePermission,
} = require("../middleware/organization");

const router = express.Router();

router.use(protect, resolveActiveOrg, requireOrganization);

router.post("/", requirePermission("leave:request"), validateCreateLeaveRequest, leaveController.submitLeaveRequest);
router.get("/my", requirePermission("leave:view-own"), leaveController.listMyLeaveRequests);
router.get("/review", requirePermission("leave:review"), validateListLeavesQuery, leaveController.listReviewableLeaveRequests);
router.patch("/:id/review", requirePermission("leave:review"), validateReviewLeaveRequest, leaveController.reviewLeaveRequest);
router.patch("/:id/cancel", requirePermission("leave:view-own"), validateCancelLeaveRequest, leaveController.cancelLeaveRequest);

module.exports = router;
