const ALLOWED_ERROR_CODES = new Set([
  "TOKEN_EXPIRED",
  "CSRF_FAILED",
  "NO_ACTIVE_ORGANIZATION",
  "INCOMPLETE_DEPENDENCIES",
  "ASSIGNMENT_CONFLICT",
  "VALIDATION_ERROR",
  "RATE_LIMITED",
  "INVALID_EMAIL",
  "DISPOSABLE_EMAIL",
  "INVALID_EMAIL_DOMAIN",
  "COMPROMISED_PASSWORD",
  "OAUTH_ERROR",
  "AUTH_METHOD_REQUIRED",
]);

const errorHandler = (error, req, res, next) => {
  let statusCode = error.statusCode || 500;
  let message = error.message;
  let code = ALLOWED_ERROR_CODES.has(error.code) ? error.code : undefined;

  if (error.name === "ZodError") {
    statusCode = 400;
    code = "VALIDATION_ERROR";
    message = error.issues.map((i) => i.message).join(", ");
  } else if (error.name === "ValidationError") {
    statusCode = 400;
    code = "VALIDATION_ERROR";
    message = Object.values(error.errors)
      .map((e) => e.message)
      .join(", ");
  } else if (error.code === 11000) {
    statusCode = 400;
    message = "Duplicate value entered";
  } else if (error.name === "CastError") {
    statusCode = 404;
    message = "Resource not found";
  }

  const payload = {
    success: false,
    message: statusCode === 500 ? "Internal server error" : message,
  };

  if (statusCode < 500) {
    if (code) payload.code = code;
    const data = {};
    if (Array.isArray(error.incompleteDependencies)) {
      data.incompleteDependencies = error.incompleteDependencies;
    }
    if (error.conflicts && typeof error.conflicts === "object") {
      data.conflicts = error.conflicts;
    }
    if (error.suggestion && typeof error.suggestion === "string") {
      data.suggestion = error.suggestion;
    }
    if (Object.keys(data).length > 0) {
      payload.data = data;
    }
  }

  res.status(statusCode).json(payload);
};

module.exports = errorHandler;
