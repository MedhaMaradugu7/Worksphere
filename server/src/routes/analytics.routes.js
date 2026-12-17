const express = require("express");
const analyticsController = require("../controllers/analytics.controller");
const { validateAnalyticsQuery } = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const {
  resolveActiveOrg,
  requireOrganization,
  requirePermission,
} = require("../middleware/organization");

const router = express.Router();

router.use(protect, resolveActiveOrg, requireOrganization);

router.get("/", requirePermission("analytics:view"), validateAnalyticsQuery, analyticsController.getAnalytics);

module.exports = router;
