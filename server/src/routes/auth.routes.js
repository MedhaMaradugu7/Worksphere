const express = require("express");
const authController = require("../controllers/auth.controller");
const { register, login } = require("../middleware/validate");
const { protect } = require("../middleware/auth");

const router = express.Router();

router.post("/register", register, authController.register);
router.post("/login", login, authController.login);
router.post("/logout", authController.logout);
router.get("/me", protect, authController.me);

module.exports = router;
