const jwt = require("jsonwebtoken");
const env = require("../config/env");
const User = require("../models/User");
const { ACCESS_COOKIE } = require("../utils/token");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const extractAccessToken = (req) =>
  req.cookies?.[ACCESS_COOKIE] ||
  req.cookies?.access_token ||
  req.cookies?.token || // legacy Phase 1 cookie name (removed in Phase 2; harmless)
  (req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.split(" ")[1]
    : null);

// Verify the short-lived access token only. Never accepts refresh tokens.
const protect = async (req, res, next) => {
  try {
    const token = extractAccessToken(req);
    if (!token) {
      return next(createError(401, "Not authorized, no token"));
    }

    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    const user = await User.findById(decoded.id).select("-password");

    if (!user) {
      return next(createError(401, "Not authorized, user not found"));
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      const err = createError(401, "Access token expired");
      err.code = "TOKEN_EXPIRED";
      return next(err);
    }
    next(createError(401, "Not authorized, token failed"));
  }
};

// Optional auth: attaches req.user when a valid access token is present,
// never rejects. Used by the invitation preview route.
const optionalAuth = async (req, res, next) => {
  try {
    const token = extractAccessToken(req);
    if (token) {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
      const user = await User.findById(decoded.id).select("-password");
      if (user) req.user = user;
    }
  } catch {
    // anonymous is fine here
  }
  next();
};

// Legacy helper kept for back-compat; org routes use requireOrgRole instead.
const restrictTo = (...roles) => (req, res, next) => {
  // Phase 1 global role is deprecated; treat org role as authoritative.
  const role = req.membership?.role || req.user?.role;
  if (!roles.includes(role)) {
    return next(createError(403, "Forbidden: insufficient permissions"));
  }
  next();
};

module.exports = { protect, optionalAuth, restrictTo, createError, extractAccessToken };
