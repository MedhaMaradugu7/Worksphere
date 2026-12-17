const express = require("express");
const projectController = require("../controllers/project.controller");
const taskController = require("../controllers/task.controller");
const {
  validateCreateProject,
  validateUpdateProject,
  validateCreateTask,
  validateProjectsQuery,
} = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const { resolveActiveOrg, requireOrganization } = require("../middleware/organization");

const router = express.Router();

router.use(protect, resolveActiveOrg, requireOrganization);

router
  .route("/")
  .post(validateCreateProject, projectController.createProject)
  .get(validateProjectsQuery, projectController.getProjects);

router
  .route("/:id")
  .get(projectController.getProject)
  .patch(validateUpdateProject, projectController.updateProject)
  .delete(projectController.deleteProject);

router
  .route("/:projectId/tasks")
  .post(validateCreateTask, taskController.createTask)
  .get(taskController.getTasks);

module.exports = router;
