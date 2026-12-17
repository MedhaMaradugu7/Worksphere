const express = require("express");
const taskController = require("../controllers/task.controller");
const { validateUpdateTask, validateCreateTaskComment, validateMyTasksQuery } = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const { resolveActiveOrg, requireOrganization } = require("../middleware/organization");

const router = express.Router();

router.use(protect, resolveActiveOrg, requireOrganization);

// Phase 4: tasks assigned to the logged-in user (registered before /:id).
router.get("/my", validateMyTasksQuery, taskController.getMyTasks);

router
  .route("/:id")
  .patch(validateUpdateTask, taskController.updateTask)
  .delete(taskController.deleteTask);

// Phase 4: task comments (participants or the assignee only).
router.post("/:id/comments", validateCreateTaskComment, taskController.addTaskComment);

module.exports = router;
