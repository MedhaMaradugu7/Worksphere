const express = require("express");
const departmentController = require("../controllers/department.controller");
const {
  validateCreateDepartment,
  validateUpdateDepartment,
  validateAssignDepartmentHead,
} = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const {
  resolveActiveOrg,
  requireOrganization,
  requirePermission,
} = require("../middleware/organization");

const router = express.Router();

router.use(protect, resolveActiveOrg, requireOrganization);

router.post("/", requirePermission("department:create"), validateCreateDepartment, departmentController.createDepartment);
router.get("/", requirePermission("department:view"), departmentController.listDepartments);

router
  .route("/:id")
  .get(requirePermission("department:view"), departmentController.getDepartment)
  .patch(requirePermission("department:update"), validateUpdateDepartment, departmentController.updateDepartment)
  .delete(requirePermission("department:delete"), departmentController.deleteDepartment);

router.patch(
  "/:id/head",
  requirePermission("department:update"),
  validateAssignDepartmentHead,
  departmentController.assignDepartmentHead
);

router.get("/:id/members", requirePermission("department:view"), departmentController.listDepartmentMembers);

module.exports = router;
