const { z } = require("zod");

// All request-body schemas are .strict(): unknown fields (including a
// client-supplied `role`, `organization`, `owner`, ...) are rejected
// with 400 instead of being silently spread into documents. This is
// the primary anti-privilege-escalation control at the API boundary.

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

const { passwordSchema } = require("../utils/passwordPolicy");

// Phases 4-7: the full password policy applies wherever a password is
// SET (register/reset/change). Login keeps the loose schema so legacy
// passwords are never locked out.
const registerSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().max(254).email(),
    password: passwordSchema,
  })
  .strict();

const emailCheckSchema = z
  .object({
    email: z.string().trim().min(1).max(254),
  })
  .strict();

const passwordCheckSchema = z
  .object({
    password: z.string().min(1).max(128),
  })
  .strict();

const setPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: passwordSchema,
  })
  .strict()
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

const unlinkGoogleSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
  })
  .strict();

const forgotPasswordSchema = z
  .object({
    email: z.string().trim().max(254).email(),
  })
  .strict();

const resetPasswordSchema = z
  .object({
    token: z.string().min(10).max(512),
    password: passwordSchema,
    confirmPassword: passwordSchema,
  })
  .strict()
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordSchema,
    confirmPassword: passwordSchema,
  })
  .strict()
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

const verifyEmailRequestSchema = z.object({}).strict();

const verifyEmailConfirmSchema = z
  .object({
    token: z.string().min(10).max(512),
  })
  .strict();

const loginSchema = z
  .object({
    email: z.string().trim().email(),
    password: z.string().min(1).max(128),
  })
  .strict();

const refreshSchema = z.object({}).strict();

const createOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
  })
  .strict();

const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    status: z.enum(["active", "suspended"]).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "No updatable fields provided");

const switchOrganizationSchema = z
  .object({
    organizationId: objectId,
  })
  .strict();

const updateMemberRoleSchema = z
  .object({
    role: z.enum(["admin", "manager", "member"]),
  })
  .strict();

const createInvitationSchema = z
  .object({
    email: z.string().trim().email(),
    role: z.enum(["admin", "manager", "member"]),
  })
  .strict();

const acceptInvitationSchema = z
  .object({
    token: z.string().min(10).max(512),
  })
  .strict();

// Phase 4: cancelled added; all Phase 2 status values preserved.
const projectStatus = z.enum(["planning", "active", "on-hold", "completed", "archived", "cancelled"]);
const projectPriority = z.enum(["low", "medium", "high", "critical"]);

const createProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(5000).optional(),
    status: projectStatus.optional(),
    priority: projectPriority.optional(),
    members: z.array(objectId).max(500).optional(),
    startDate: z.string().datetime().or(z.string().date()).optional(),
    endDate: z.string().datetime().or(z.string().date()).optional(),
  })
  .strict();

const updateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(5000).optional(),
    status: projectStatus.optional(),
    priority: projectPriority.optional(),
    members: z.array(objectId).max(500).optional(),
    startDate: z.string().datetime().or(z.string().date()).optional(),
    endDate: z.string().datetime().or(z.string().date()).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "No updatable fields provided");

// Backward-compatible (Phase 4): todo/in-progress/done preserved;
// in-review and blocked added. "done" remains the complete value.
const taskStatus = z.enum(["todo", "in-progress", "in-review", "blocked", "done"]);
const taskPriority = z.enum(["low", "medium", "high", "critical"]);

const dateInput = z.string().datetime().or(z.string().date());

const createTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    description: z.string().trim().max(5000).optional(),
    status: taskStatus.optional(),
    priority: taskPriority.optional(),
    assignee: objectId.nullable().optional(),
    startDate: dateInput.optional(),
    dueDate: dateInput.optional(),
    estimatedHours: z.number().min(0).max(10000).optional(),
    dependencies: z.array(objectId).max(100).optional(),
    confirmConflicts: z.boolean().optional(),
  })
  .strict();

const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().trim().max(5000).optional(),
    status: taskStatus.optional(),
    priority: taskPriority.optional(),
    assignee: objectId.nullable().optional(),
    startDate: dateInput.nullable().optional(),
    dueDate: dateInput.nullable().optional(),
    estimatedHours: z.number().min(0).max(10000).nullable().optional(),
    dependencies: z.array(objectId).max(100).optional(),
    // Phase 5 assignment-conflict override: set only after the caller
    // saw soft-conflict warnings. Hard conflicts always reject.
    confirmConflicts: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "No updatable fields provided");

const createTaskCommentSchema = z
  .object({
    body: z.string().trim().min(1).max(5000),
  })
  .strict();

// Member (Employee) projects: narrowed update — status only is still
// validated here; the controller additionally rejects other fields for
// members regardless of what this schema would allow.
const updateTaskStatusSchema = z
  .object({
    status: taskStatus,
  })
  .strict();

// ---- Phase 3: employees, departments, reporting -----------------------

const employmentType = z.enum(["full-time", "part-time", "intern", "contract"]);
const employmentStatus = z.enum(["active", "on-leave", "inactive"]);

const employeeIdSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9-]{2,19}$/, "Invalid employee ID"));

const personalEmployeeFields = {
  phoneNumber: z.string().trim().max(40).optional(),
  skills: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  profileInfo: z.string().trim().max(2000).optional(),
};

const createEmployeeSchema = z
  .object({
    userId: objectId,
    employeeId: employeeIdSchema,
    fullName: z.string().trim().min(1).max(160),
    email: z.string().trim().email().optional(),
    designation: z.string().trim().max(120).optional(),
    departmentId: objectId.nullable().optional(),
    reportingManagerId: objectId.nullable().optional(),
    employmentType: employmentType.optional(),
    employmentStatus: employmentStatus.optional(),
    joiningDate: z.string().datetime().or(z.string().date()).optional(),
    ...personalEmployeeFields,
  })
  .strict();

const updateEmployeeSchema = z
  .object({
    fullName: z.string().trim().min(1).max(160).optional(),
    email: z.string().trim().email().nullable().optional(),
    designation: z.string().trim().max(120).optional(),
    employmentType: employmentType.optional(),
    joiningDate: z.string().datetime().or(z.string().date()).nullable().optional(),
    ...personalEmployeeFields,
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "No updatable fields provided");

const updateEmploymentStatusSchema = z
  .object({ employmentStatus })
  .strict();

const updateMyProfileSchema = z
  .object(personalEmployeeFields)
  .strict()
  .refine((v) => Object.keys(v).length > 0, "No updatable fields provided");

const transferEmployeeSchema = z
  .object({
    departmentId: objectId.nullable(),
  })
  .strict();

const assignReportingManagerSchema = z
  .object({
    reportingManagerId: objectId.nullable(),
  })
  .strict();

const createDepartmentSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).optional(),
    departmentHeadId: objectId.nullable().optional(),
  })
  .strict();

const updateDepartmentSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "No updatable fields provided");

const assignDepartmentHeadSchema = z
  .object({
    departmentHeadId: objectId.nullable(),
  })
  .strict();

const workforceStatsSchema = z.object({}).strict();

// ---- Phase 5: leave & workforce coordination ---------------------------

const leaveType = z.enum(["casual", "sick", "earned", "emergency", "other"]);

const createLeaveRequestSchema = z
  .object({
    leaveType,
    startDate: dateInput,
    endDate: dateInput,
    reason: z.string().trim().min(1).max(2000),
  })
  .strict();

const reviewLeaveRequestSchema = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    reviewerRemarks: z.string().trim().max(2000).optional(),
  })
  .strict();

const cancelLeaveRequestSchema = z.object({}).strict();

const dateQuery = z.string().datetime().or(z.string().date());

const availabilityQuerySchema = z
  .object({
    date: dateQuery.or(z.literal("")).optional(),
    from: dateQuery.or(z.literal("")).optional(),
    to: dateQuery.or(z.literal("")).optional(),
    departmentId: objectId.or(z.literal("")).optional(),
  })
  .strict();

const workloadQuerySchema = z
  .object({
    from: dateQuery.or(z.literal("")).optional(),
    to: dateQuery.or(z.literal("")).optional(),
    departmentId: objectId.or(z.literal("")).optional(),
  })
  .strict();

const recommendationsQuerySchema = z
  .object({
    projectId: objectId.or(z.literal("")).optional(),
    departmentId: objectId.or(z.literal("")).optional(),
    skill: z.string().trim().max(80).optional(),
    from: dateQuery.or(z.literal("")).optional(),
    to: dateQuery.or(z.literal("")).optional(),
  })
  .strict();

const listLeavesQuerySchema = z
  .object({
    status: z.enum(["pending", "approved", "rejected", "cancelled", ""]).optional(),
    leaveType: leaveType.or(z.literal("")).optional(),
    search: z.string().trim().max(200).optional(),
  })
  .strict();

// ---- Phase 6: notifications, analytics, audit --------------------------

const listNotificationsQuerySchema = z
  .object({
    page: z.string().optional(),
    limit: z.string().optional(),
    unread: z.enum(["true", "false", ""]).optional(),
  })
  .strict();

const markNotificationReadSchema = z.object({}).strict();

const markAllNotificationsReadSchema = z.object({}).strict();

const analyticsQuerySchema = z.object({}).strict();

const listAuditLogsQuerySchema = z
  .object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().trim().max(200).optional(),
    action: z.string().trim().max(80).optional(),
    entityType: z.string().trim().max(80).optional(),
    from: dateQuery.or(z.literal("")).optional(),
    to: dateQuery.or(z.literal("")).optional(),
  })
  .strict();

const makeValidator = (schema) => (req, res, next) => {
  try {
    req.body = schema.parse(req.body ?? {});
    next();
  } catch (error) {
    next(error);
  }
};

const makeQueryValidator = (schema) => (req, res, next) => {
  try {
    // Express 5 defines req.query as a getter-only property; validate and
    // store the parsed result on req.validatedQuery without reassigning req.query.
    req.validatedQuery = schema.parse(req.query ?? {});
    next();
  } catch (error) {
    next(error);
  }
};

const projectsQuerySchema = z
  .object({
    search: z.string().trim().max(200).optional(),
    status: projectStatus.or(z.literal("")).optional(),
    priority: projectPriority.or(z.literal("")).optional(),
    owner: objectId.or(z.literal("")).optional(),
  })
  .strict();

const myTasksQuerySchema = z
  .object({
    search: z.string().trim().max(200).optional(),
    status: taskStatus.or(z.literal("")).optional(),
    projectId: objectId.or(z.literal("")).optional(),
    overdue: z.enum(["true", "false", ""]).optional(),
  })
  .strict();

module.exports = {
  objectId,
  validateRegister: makeValidator(registerSchema),
  validateLogin: makeValidator(loginSchema),
  validateForgotPassword: makeValidator(forgotPasswordSchema),
  validateResetPassword: makeValidator(resetPasswordSchema),
  validateChangePassword: makeValidator(changePasswordSchema),
  validateVerifyEmailRequest: makeValidator(verifyEmailRequestSchema),
  validateVerifyEmailConfirm: makeValidator(verifyEmailConfirmSchema),
  validateEmailCheck: makeValidator(emailCheckSchema),
  validatePasswordCheck: makeValidator(passwordCheckSchema),
  validateSetPassword: makeValidator(setPasswordSchema),
  validateUnlinkGoogle: makeValidator(unlinkGoogleSchema),
  validateRefresh: makeValidator(refreshSchema),
  validateCreateOrganization: makeValidator(createOrganizationSchema),
  validateUpdateOrganization: makeValidator(updateOrganizationSchema),
  validateSwitchOrganization: makeValidator(switchOrganizationSchema),
  validateUpdateMemberRole: makeValidator(updateMemberRoleSchema),
  validateCreateInvitation: makeValidator(createInvitationSchema),
  validateAcceptInvitation: makeValidator(acceptInvitationSchema),
  validateCreateProject: makeValidator(createProjectSchema),
  validateUpdateProject: makeValidator(updateProjectSchema),
  validateCreateTask: makeValidator(createTaskSchema),
  validateUpdateTask: makeValidator(updateTaskSchema),
  validateUpdateTaskStatus: makeValidator(updateTaskStatusSchema),
  validateCreateEmployee: makeValidator(createEmployeeSchema),
  validateUpdateEmployee: makeValidator(updateEmployeeSchema),
  validateUpdateEmploymentStatus: makeValidator(updateEmploymentStatusSchema),
  validateUpdateMyProfile: makeValidator(updateMyProfileSchema),
  validateTransferEmployee: makeValidator(transferEmployeeSchema),
  validateAssignReportingManager: makeValidator(assignReportingManagerSchema),
  validateCreateDepartment: makeValidator(createDepartmentSchema),
  validateUpdateDepartment: makeValidator(updateDepartmentSchema),
  validateAssignDepartmentHead: makeValidator(assignDepartmentHeadSchema),
  validateWorkforceStats: makeQueryValidator(workforceStatsSchema),
  validateCreateTaskComment: makeValidator(createTaskCommentSchema),
  validateProjectsQuery: makeQueryValidator(projectsQuerySchema),
  validateMyTasksQuery: makeQueryValidator(myTasksQuerySchema),
  validateCreateLeaveRequest: makeValidator(createLeaveRequestSchema),
  validateReviewLeaveRequest: makeValidator(reviewLeaveRequestSchema),
  validateCancelLeaveRequest: makeValidator(cancelLeaveRequestSchema),
  validateListLeavesQuery: makeQueryValidator(listLeavesQuerySchema),
  validateAvailabilityQuery: makeQueryValidator(availabilityQuerySchema),
  validateWorkloadQuery: makeQueryValidator(workloadQuerySchema),
  validateRecommendationsQuery: makeQueryValidator(recommendationsQuerySchema),
  validateListNotifications: makeQueryValidator(listNotificationsQuerySchema),
  validateMarkNotificationRead: makeValidator(markNotificationReadSchema),
  validateMarkAllNotificationsRead: makeValidator(markAllNotificationsReadSchema),
  validateAnalyticsQuery: makeQueryValidator(analyticsQuerySchema),
  validateListAuditLogs: makeQueryValidator(listAuditLogsQuerySchema),
  schemas: {
    registerSchema,
    loginSchema,
    forgotPasswordSchema,
    resetPasswordSchema,
    changePasswordSchema,
    verifyEmailRequestSchema,
    verifyEmailConfirmSchema,
    emailCheckSchema,
    passwordCheckSchema,
    setPasswordSchema,
    unlinkGoogleSchema,
    createOrganizationSchema,
    updateOrganizationSchema,
    switchOrganizationSchema,
    updateMemberRoleSchema,
    createInvitationSchema,
    acceptInvitationSchema,
    createProjectSchema,
    updateProjectSchema,
    createTaskSchema,
    updateTaskSchema,
    updateTaskStatusSchema,
    createEmployeeSchema,
    updateEmployeeSchema,
    updateEmploymentStatusSchema,
    updateMyProfileSchema,
    transferEmployeeSchema,
    assignReportingManagerSchema,
    createDepartmentSchema,
    updateDepartmentSchema,
    assignDepartmentHeadSchema,
    workforceStatsSchema,
    createTaskCommentSchema,
    createLeaveRequestSchema,
    reviewLeaveRequestSchema,
    cancelLeaveRequestSchema,
    availabilityQuerySchema,
    workloadQuerySchema,
    recommendationsQuerySchema,
    listNotificationsQuerySchema,
    markNotificationReadSchema,
    markAllNotificationsReadSchema,
    analyticsQuerySchema,
    listAuditLogsQuerySchema,
  },
};
