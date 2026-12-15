const jwt = require("jsonwebtoken");
const env = require("../config/env");
const User = require("../models/User");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const protect = async (req, res, next) => {
  try {
    const token =
      req.cookies?.token ||
      (req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.split(" ")[1]
        : null);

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
    next(createError(401, "Not authorized, token failed"));
  }
};

const restrictTo = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user?.role)) {
    return next(
      createError(403, "Forbidden: insufficient permissions")
    );
  }
  next();
};

module.exports = { protect, restrictTo };
