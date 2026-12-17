const express = require("express");
const notificationController = require("../controllers/notification.controller");
const {
  validateListNotifications,
  validateMarkNotificationRead,
  validateMarkAllNotificationsRead,
} = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const {
  resolveActiveOrg,
  requireOrganization,
  requirePermission,
} = require("../middleware/organization");

const router = express.Router();

router.use(protect, resolveActiveOrg, requireOrganization);

router.get("/", requirePermission("notification:view"), validateListNotifications, notificationController.listNotifications);
router.patch("/read-all", requirePermission("notification:view"), validateMarkAllNotificationsRead, notificationController.markAllNotificationsRead);
router.patch("/:id/read", requirePermission("notification:view"), validateMarkNotificationRead, notificationController.markNotificationRead);

module.exports = router;
