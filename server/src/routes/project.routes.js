const express = require("express");
const projectController = require("../controllers/project.controller");
const taskController = require("../controllers/task.controller");
const { protect } = require("../middleware/auth");

const router = express.Router();

router.use(protect);

router
  .route("/")
  .post(projectController.createProject)
  .get(projectController.getProjects);

router
  .route("/:id")
  .get(projectController.getProject)
  .patch(projectController.updateProject)
  .delete(projectController.deleteProject);

router
  .route("/:projectId/tasks")
  .post(taskController.createTask)
  .get(taskController.getTasks);

module.exports = router;
