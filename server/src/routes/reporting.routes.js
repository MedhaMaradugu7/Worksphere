const express = require("express");
const reportingController = require("../controllers/reporting.controller");
const { validateAssignReportingManager, validateWorkforceStats } = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const {
  resolveActiveOrg,
  requireOrganization,
  requirePermission,
} = require("../middleware/organization");

const router = express.Router();

router.use(protect, resolveActiveOrg, requireOrganization);

router.get("/stats", requirePermission("employee:view"), validateWorkforceStats, reportingController.getWorkforceStats);
router.get("/my-manager", requirePermission("reporting:view"), reportingController.getMyManager);
router.get("/direct-reports/:id", requirePermission("reporting:view"), reportingController.getDirectReports);
router.patch(
  "/employees/:id/reporting-manager",
  requirePermission("reporting:assign"),
  validateAssignReportingManager,
  reportingController.assignReportingManager
);

module.exports = router;
