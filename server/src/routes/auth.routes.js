const express = require("express");
const authController = require("../controllers/auth.controller");
const {
  validateRegister,
  validateLogin,
  validateRefresh,
  validateForgotPassword,
  validateResetPassword,
  validateChangePassword,
  validateSetPassword,
  validateUnlinkGoogle,
  validateVerifyEmailRequest,
  validateVerifyEmailConfirm,
  validateEmailCheck,
  validatePasswordCheck,
} = require("../middleware/validate");
const { protect } = require("../middleware/auth");
const { resolveActiveOrg } = require("../middleware/organization");
const {
  accountFlowLimiter,
  verifyRequestLimiter,
  emailValidationLimiter,
  passwordCheckLimiter,
  oauthLimiter,
} = require("../middleware/rateLimit");

const router = express.Router();

router.post("/register", validateRegister, authController.register);
router.post("/login", validateLogin, authController.login);
router.post("/refresh", validateRefresh, authController.refresh);
router.post("/logout", authController.logout);
router.get("/me", protect, resolveActiveOrg, authController.me);

// Pre-auth validation & provider metadata
router.get("/providers", authController.getAuthProviders);
router.post("/validate-email", emailValidationLimiter, validateEmailCheck, authController.validateEmailCheck);
router.post("/check-password", passwordCheckLimiter, validatePasswordCheck, authController.checkPasswordBreachEndpoint);

// Google OAuth / OpenID Connect (PKCE + state + nonce)
router.get("/google/start", oauthLimiter, authController.googleStart);
router.get("/google/callback", oauthLimiter, authController.googleCallback);
router.post("/google/link/start", protect, oauthLimiter, authController.googleLinkStart);
router.post("/google/unlink", protect, validateUnlinkGoogle, authController.unlinkGoogle);

// Account security (rate-limited; reset/verify public by token).
router.post("/forgot-password", accountFlowLimiter, validateForgotPassword, authController.forgotPassword);
router.post("/reset-password", accountFlowLimiter, validateResetPassword, authController.resetPassword);
router.patch("/change-password", protect, validateChangePassword, authController.changePassword);
router.post("/set-password", protect, validateSetPassword, authController.setPassword);
router.post("/verify-email/request", protect, verifyRequestLimiter, validateVerifyEmailRequest, authController.requestEmailVerification);
router.post("/verify-email/confirm", accountFlowLimiter, validateVerifyEmailConfirm, authController.confirmEmailVerification);

module.exports = router;
