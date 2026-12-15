const errorHandler = (error, req, res, next) => {
  let statusCode = error.statusCode || 500;
  let message = error.message;

  if (error.name === "ZodError") {
    statusCode = 400;
    message = error.issues.map((i) => i.message).join(", ");
  } else if (error.name === "ValidationError") {
    statusCode = 400;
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

  res.status(statusCode).json({
    success: false,
    message: statusCode === 500 ? "Internal server error" : message,
  });
};

module.exports = errorHandler;