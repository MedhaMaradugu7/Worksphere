const express = require("express");
const auditController = require("../controllers/audit.controller");
const { validateListAuditLogs } = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const {
  resolveActiveOrg,
  requireOrganization,
  requirePermission,
} = require("../middleware/organization");

const router = express.Router();

router.use(protect, resolveActiveOrg, requireOrganization);

router.get("/", requirePermission("audit:view"), validateListAuditLogs, auditController.listAuditLogs);

module.exports = router;
