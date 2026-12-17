const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const { rateLimit } = require("express-rate-limit");
const env = require("./config/env");

const notFound = require("./middleware/notFound");
const errorHandler = require("./middleware/errorHandler");
const { csrfProtection } = require("./middleware/csrf");
const authRoutes = require("./routes/auth.routes");
const organizationRoutes = require("./routes/organization.routes");
const invitationRoutes = require("./routes/invitation.routes");
const projectRoutes = require("./routes/project.routes");
const taskRoutes = require("./routes/task.routes");
const employeeRoutes = require("./routes/employee.routes");
const departmentRoutes = require("./routes/department.routes");
const reportingRoutes = require("./routes/reporting.routes");
const leaveRoutes = require("./routes/leave.routes");
const coordinationRoutes = require("./routes/coordination.routes");
const notificationRoutes = require("./routes/notification.routes");
const analyticsRoutes = require("./routes/analytics.routes");
const auditRoutes = require("./routes/audit.routes");

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: (origin, callback) => {
      // Non-browser clients (tests, curl) send no Origin: allow.
      if (!origin) return callback(null, true);
      if (env.clientUrls.includes(origin)) return callback(null, true);
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// General API limiter.
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  })
);

// Stricter limiter for credential endpoints.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many attempts, please try again later" },
});
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/refresh", authLimiter);

// Double-submit CSRF for all state-changing, cookie-authenticated calls.
app.use(csrfProtection);

app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "WorkSphere API is running",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/organizations", organizationRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/employees", employeeRoutes);
app.use("/api/departments", departmentRoutes);
app.use("/api/reporting", reportingRoutes);
app.use("/api/leaves", leaveRoutes);
app.use("/api/coordination", coordinationRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/audit-logs", auditRoutes);
// Invitation routes mount org-nested + top-level accept/preview paths.
app.use("/api", invitationRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
