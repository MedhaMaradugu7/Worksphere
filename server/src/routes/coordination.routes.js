const express = require("express");
const coordinationController = require("../controllers/coordination.controller");
const {
  validateAvailabilityQuery,
  validateWorkloadQuery,
  validateRecommendationsQuery,
} = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const {
  resolveActiveOrg,
  requireOrganization,
  requirePermission,
} = require("../middleware/organization");

const router = express.Router();

router.use(protect, resolveActiveOrg, requireOrganization);

router.get("/availability", requirePermission("employee:view"), validateAvailabilityQuery, coordinationController.listAvailability);
router.get("/workload", requirePermission("task:assign"), validateWorkloadQuery, coordinationController.listWorkload);
router.get("/recommendations", requirePermission("task:assign"), validateRecommendationsQuery, coordinationController.recommendEmployees);

module.exports = router;
