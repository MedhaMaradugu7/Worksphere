const express = require("express");
const employeeController = require("../controllers/employee.controller");
const {
  validateCreateEmployee,
  validateUpdateEmployee,
  validateUpdateEmploymentStatus,
  validateUpdateMyProfile,
  validateTransferEmployee,
  validateAssignReportingManager,
} = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const {
  resolveActiveOrg,
  requireOrganization,
  requirePermission,
} = require("../middleware/organization");

const router = express.Router();

router.use(protect, resolveActiveOrg, requireOrganization);

// Members who can be given a new profile. Admin-only because it exposes
// membership emails for provisioning.
router.get(
  "/candidates",
  requirePermission("employee:create"),
  employeeController.listMembersWithoutProfile
);

router.get("/me-profile", employeeController.getMyProfile);
router.patch("/me-profile", validateUpdateMyProfile, employeeController.updateMyProfile);

// A user with no profile in this organization receives a deliberate 404
// from the service; My Profile renders an explicit empty state.
router.post("/", requirePermission("employee:create"), validateCreateEmployee, employeeController.createEmployee);
router.get("/", requirePermission("employee:view"), employeeController.listEmployees);

router
  .route("/:id")
  .get(requirePermission("employee:view"), employeeController.getEmployee)
  .patch(requirePermission("employee:update"), validateUpdateEmployee, employeeController.updateEmployee);

router.patch(
  "/:id/employment-status",
  requirePermission("employee:update"),
  validateUpdateEmploymentStatus,
  employeeController.updateEmploymentStatus
);

router.patch(
  "/:id/transfer",
  requirePermission("employee:update"),
  validateTransferEmployee,
  employeeController.transferEmployee
);

router.patch(
  "/:id/reporting-manager",
  requirePermission("reporting:assign"),
  validateAssignReportingManager,
  employeeController.assignReportingManager
);

router.get("/:id/direct-reports", requirePermission("reporting:view"), employeeController.getDirectReports);

module.exports = router;
