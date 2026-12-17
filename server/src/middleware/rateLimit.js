const { rateLimit } = require("express-rate-limit");

// In-process rate limiters for account-security endpoints
// (forgot/reset/verify/checks/OAuth). Single-instance appropriate —
// swap for a shared store if the API is ever horizontally scaled.
const accountFlowLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, code: "RATE_LIMITED", message: "Too many attempts, please try again later" },
});

const verifyRequestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, code: "RATE_LIMITED", message: "Too many attempts, please try again later" },
});

const emailValidationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, code: "RATE_LIMITED", message: "Too many email checks, please slow down" },
});

const passwordCheckLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, code: "RATE_LIMITED", message: "Too many password checks, please slow down" },
});

const oauthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, code: "RATE_LIMITED", message: "Too many OAuth attempts, please try again later" },
});

module.exports = {
  accountFlowLimiter,
  verifyRequestLimiter,
  emailValidationLimiter,
  passwordCheckLimiter,
  oauthLimiter,
};
