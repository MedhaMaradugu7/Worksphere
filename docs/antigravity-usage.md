# Antigravity Usage — WorkSphere

A factual record of Antigravity's contributions, bug fixes, implementation, and verification during the continuation of WorkSphere from the Phase 1–3 / partial Phase 4–5 Code0 handoff. (`docs/code0-usage.md` is preserved unchanged.)

## 1. Initial Assessment & Stabilization (Step 1)

- **Test infrastructure & Node runtime diagnosis:**
  - Identified that default PATH Node `v18.20.8` crashed `mongodb-memory-server`'s `webidl-conversions` (`ArrayBuffer.prototype.resizable`), whereas Node `v20.19.5` resolved it; also identified `MongoMemoryServer` 10s `launchTimeout` and Jest 5s hook timeout failures.
  - Created `server/jest.config.js` (`testTimeout: 120000`) and shared `startTestDb` / `stopTestDb` helpers in `server/tests/helpers.js` (`launchTimeout: 60000` and safe teardown) across all backend test suites.
- **Bug fixes:**
  - Updated `server/src/middleware/errorHandler.js` to expose only allowlisted safe error codes (`TOKEN_EXPIRED`, `CSRF_FAILED`, `NO_ACTIVE_ORGANIZATION`, `INCOMPLETE_DEPENDENCIES`, `ASSIGNMENT_CONFLICT`, `VALIDATION_ERROR`, `RATE_LIMITED`) and safe structured `data` (`incompleteDependencies`, `conflicts`) while keeping 500 responses generic.
  - Added `makeQueryValidator` in `server/src/middleware/validate.js` so GET query validators (`validateWorkforceStats`, `validateProjectsQuery`, `validateMyTasksQuery`, Phase 5/6 query validators) validate `req.query` instead of `req.body`.
  - Fixed `client/src/pages/DashboardPage.jsx` project query key to be organization-scoped (`projectQueryKeys.projects(orgId)`).
  - Fixed `client/src/pages/ProjectDetailPage.jsx` `editForm` initialization (moved into `useEffect`) and `TaskDetail` dependency candidate filtering so existing dependencies are preserved when adding new ones.
  - Fixed unused `React` import in `client/src/features/auth/store/AuthContext.test.jsx` and configured `react/prop-types: off` in `client/eslint.config.js` (matching the existing JS codebase without `prop-types`).

## 2. Phase 4 & Account Security Completion (Steps 2 & 4)

- **Phase 4 completion:**
  - Added full task editing (title, description, priority, assignee, start/due dates, estimated hours), task deletion with confirmation and dependency array cleanup (`$pull` from dependent tasks in `server/src/controllers/task.controller.js`), project archive/delete confirmation flows, and structured `incompleteDependencies` error rendering in `client/src/pages/ProjectDetailPage.jsx` and `client/src/pages/MyTasksPage.jsx`.
- **Account security frontend:**
  - Wired `forgotPassword`, `resetPassword`, `changePassword`, `requestEmailVerification`, and `confirmEmailVerification` in `client/src/features/auth/api/authApi.js`.
  - Created `client/src/features/auth/utils/passwordPolicy.js` (mirroring `server/src/utils/passwordPolicy.js`) and `client/src/features/auth/components/PasswordInput.jsx` (show/hide toggle, live requirements checklist, strength meter).
  - Created `ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx`, `VerifyEmailPage.jsx`, `AccountSecurityPage.jsx`, and updated `LoginPage.jsx` and `RegisterPage.jsx`.
  - **Email delivery note:** Non-production verification used Nodemailer's `streamTransport` capture in `server/tests/auth-security.test.js`. Real external SMTP delivery was **not** tested because real SMTP credentials are not configured in this workspace.

## 3. Phase 5 — Workforce Coordination (Step 3)

- Reused `LeaveRequest.js`, `leaveService.js`, and `coordinationService.js`.
- Added deterministic employee recommendation scoring (`recommendEmployees`) in `server/src/services/coordinationService.js` (evaluating availability, workload, overdue counts, skills, department, and project membership without external AI APIs), and adjusted missing-profile handling so active org members without HR profiles are not blocked while `inactive` employees remain hard-rejected (`400`).
- Wired `coordinationService.assertAssignable` into `createTask` and `updateTask` (`confirmConflicts` support for soft `409 ASSIGNMENT_CONFLICT` warnings).
- Added `leave.controller.js`, `coordination.controller.js`, `leave.routes.js`, and `coordination.routes.js`, mounted in `server/src/app.js`.
- Built `client/src/features/workforce/api/coordinationApi.js`, `LeaveManagementPage.jsx`, `WorkforceCoordinationPage.jsx`, and soft-conflict confirmation + recommendation picker in `ProjectDetailPage.jsx`.

## 4. Phase 6 — Notifications, Analytics & Audit Logs (Step 5)

- **Notifications:** Created `Notification.js`, `notificationService.js` (event triggers + daily deduplicated overdue/upcoming deadline sync via `dedupeKey`), `notification.controller.js`, and `notification.routes.js`; built topbar bell dropdown (30s polling) and `NotificationsPage.jsx`.
- **Analytics:** Created `analyticsService.js`, `analytics.controller.js`, and `analytics.routes.js` providing real DB-driven, role-scoped metrics for Admin, Manager, and Employee dashboards (`DashboardPage.jsx`).
- **Audit Logs:** Created append-only `AuditLog.js` (update/delete middleware guards), `auditService.js` (recursive key redaction stripping passwords/tokens/hashes), `audit.controller.js`, and `audit.routes.js`, wired into org, membership, invitation, workforce, project, task, leave, and account security events, plus Admin-only `AuditLogsPage.jsx`.

## 5. Phase 7 — Enterprise UI/UX & Documentation (Steps 6 & 8)

- Applied the `#172B4D` navy / `#0F766E` teal / `#F8FAFC` background design system in `client/src/index.css` with responsive layouts (`375px`, `768px`, `1280px`, `1440px`).
- Added `LandingPage.jsx`, collapsible sidebar + mobile drawer (`AppShell.jsx`), topbar org switcher, notification bell, profile dropdown, `ToastContext.jsx`, `ConfirmDialog.jsx`, and `UiPrimitives.jsx`.
- Updated `README.md`, `docs/api.md`, and `docs/architecture.md`.

## 6. Verification Evidence (Node `v20.19.5`)

- **Backend Jest (`npm run test -w server`):** **7/7 suites, 123/123 tests passed** (`api.test.js`, `phase2.test.js`, `phase3.test.js`, `phase4.test.js`, `phase5.test.js`, `phase6.test.js`, `auth-security.test.js`).
- **Frontend Vitest (`npm run test -w client`):** **7/7 files, 26/26 tests passed**.
- **Frontend ESLint (`npm run lint -w client`):** **0 errors**, 4 `react-refresh/only-export-components` warnings.
- **Production Build (`npm run build -w client`):** **Passed** (`2399 modules transformed`, built in `8.07s`).
- **Live Browser Verification:** Verified at `http://localhost:5173` against a temporary local in-memory MongoDB preview backend (`0` Atlas records touched) across `/`, `/login`, `/forgot-password`, `/register`, `/onboarding`, `/organizations/new`, `/dashboard`, `/projects`, `/projects/:id`, `/leaves`, `/coordination`, `/notifications`, `/security`, `/audit-logs`, and `/my-tasks` at `1280x800`, `768x1024`, and `375x812` with `0` failed requests.

## 7. Atlas Kanban Timeout & Legacy Task Fix

- **Root causes identified against live MongoDB Atlas:**
  1. Legacy Phase 1 projects (`organization: null`, such as `Employee Management System`) and their tasks (`organization: null`, such as `Design database schema`) loaded project progress (`totalTasks: 1`), while `GET /api/projects/:projectId/tasks` and dependency validation filtered strictly by `{ organization: req.organization._id }`, returning `[]` (0 tasks) on legacy projects.
  2. High Atlas WAN latency combined with cold-start Mongoose `autoIndex` bursts (~45 `createIndex` calls overlapping the initial HTTP requests) and sequential MongoDB roundtrips in `resolveActiveOrg`, `loadProjectForOrg`, `getProjects`, `taskService.attachProgress`, `coordinationService.checkAssignmentConflicts`, and `task.controller.js` pushed slow requests over Axios's `15000ms` timeout, while `ProjectDetailPage.jsx` ignored `tasksQuery.isLoading` and `tasksQuery.error` (displaying `0 tasks` even while loading or errored) and Express 5's read-only `req.query` getter silently rejected reassignment in `makeQueryValidator`.
- **Fixes applied:**
  - Updated `server/src/services/taskService.js` (`getProjectTasksWithFlags`, `validateDependencies`, batched `$in` aggregation in `attachProgress`, `.lean()` queries) and `server/src/controllers/task.controller.js` (`getTasks`, `createTask`, `updateTask`) to propagate legacy owner-only scope cleanly and run independent validations/notifications/audits in parallel.
  - Updated `server/src/middleware/organization.js` (`resolveActiveOrg` `.populate("organization")`), `server/src/controllers/project.controller.js` (`loadProjectForOrg` `$or` single query, parallel + batched `getProjects`), `server/src/services/coordinationService.js`, `server/src/middleware/validate.js` (`req.validatedQuery`), and `server/src/config/database.js` (`serverSelectionTimeoutMS: 10000, maxPoolSize: 10`).
  - Updated `client/src/pages/ProjectDetailPage.jsx` to render `<LoadingSkeleton />` and `<ErrorState />` for `tasksQuery` loading/error states instead of displaying `0 tasks`.
- **Verification after final edits:**
  - **Regression test (`server/tests/phase4.test.js`):** Added legacy Phase 1 project/task retrieval + owner-only isolation + follow-up task creation test (`22/22` passed).
  - **Live Atlas read-only HTTP check:** `GET /api/projects/6b2132b9a76f5642bdf5152e/tasks` returned `200` with `"Design database schema"` in `446ms` (`433ms` repeat); `GET /api/projects/6b2132b9a76f5642bdf5152e` returned `200` in `666ms`.
  - **Full suites (Node `v20.19.5`):** Backend Jest **7/7 suites, 124/124 tests passed** (`96.089s`); Frontend Vitest **7/7 files, 26/26 tests passed**; Frontend ESLint **0 errors** (4 warnings); Vite build **passed** (`474.34 kB`, built in `8.90s`).

## 8. Employee Date-Aware Availability & Organization/Workforce UI Redesign

- **Employee date-aware availability & leave privacy (backend):**
  - Added `deriveAvailabilityStatus` and single-query batched `getEmployeeAvailabilityMap` in `server/src/services/leaveService.js` so `employmentStatus` remains untouched while date-aware `availabilityStatus` (`"Available"`, `"On Leave"`, `"Unavailable"`), `currentLeave`, and `upcomingLeave` reflect approved leaves for today and future windows without being affected by pending, rejected, or past leave requests.
  - Optimized `coordinationService.listAvailability` in `server/src/services/coordinationService.js` to batch `LeaveRequest.find` and `Task.find` across employees instead of per-employee queries.
  - Added `presentEmployees` in `server/src/services/workforceService.js` across `listEmployees`, `getEmployee`, `getMyEmployeeProfile`, `listDepartmentMembers`, `getDirectReportsForEmployee`, and profile mutation responses, preserving RBAC and leave privacy (detailed leave dates are exposed only to admins, self, and direct reporting managers).
  - Added regression test coverage in `server/tests/phase5.test.js` for active, future, past, pending, and rejected leaves plus role-based leave privacy (`125` backend tests total).
- **Employee availability UI & consistent design system rollout (frontend):**
  - Extended `StatusBadge` in `client/src/shared/ui/UiPrimitives.jsx` and helpers in `client/src/features/workforce/permissions.js` for `Available` / `On Leave` / `Unavailable` and invitation statuses.
  - Redesigned `EmployeeDirectoryPage.jsx`, `EmployeeDetailsPage.jsx`, `OrganizationMembersPage.jsx`, `OrganizationSettingsPage.jsx`, `DepartmentManagementPage.jsx`, `DepartmentDetailsPage.jsx`, `InvitationManagementPage.jsx`, `AcceptInvitationPage.jsx`, and enhanced `MyProfilePage.jsx` and `SelectOrganizationPage.jsx` using WorkSphere's `ws-*` tokens, `UiPrimitives`, `ConfirmDialog`, and `ToastContext`.
  - Added Vitest UI tests in `client/src/features/workforce/workforce.test.jsx` (`28` frontend tests total) and verified all redesigned flows and responsive layouts in the browser against a temporary local in-memory backend (`0` Atlas records modified).

## 9. Brevo HTTPS Transactional Email Integration

- **Brevo HTTPS API client & config (`server/src/config/env.js`, `server/src/utils/mailer.js`, `server/.env.example`):**
  - Added `MAIL_PROVIDER`, `BREVO_API_KEY`, `MAIL_FROM_NAME`, and `MAIL_FROM_EMAIL` configuration alongside preserved SMTP (`SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS`/`SMTP_URL`) and dev/test `streamTransport` capture.
  - Integrated Brevo's `https://api.brevo.com/v3/smtp/email` HTTPS API with Node 20 `fetch` and a `10000ms` `AbortController` timeout (compatible with Render's free hosting plan without outbound SMTP connections), failing soft on timeouts/API errors and masking logs so API keys, reset/verification/invitation tokens, and URLs are never exposed.
  - Updated `env.js#clientBaseUrl` so production Render deployments resolve non-localhost Vercel origins (`CLIENT_URLS` / `CLIENT_URL`) for all emailed links.
- **Branded HTML + plain-text templates (`server/src/utils/emailTemplates.js`) & workflow wiring:**
  - Created HTML-escaped WorkSphere-branded HTML (`#172B4D` navy / `#0F766E` teal) and plain-text templates for password resets, email verification (`server/src/controllers/auth.controller.js`), and organization invitations (`server/src/controllers/invitation.controller.js`).
- **Mocked automated tests (`server/tests/brevo-mailer.test.js`):**
  - Added unit and Supertest end-to-end tests mocking `fetch` against Brevo's endpoint for password reset, email verification, organization invitations, 401/502 API failures, timeouts, missing config, XSS escaping, and Vercel `clientBaseUrl` resolution (`0` real emails sent). Real Brevo credential email delivery remains unverified here because live Brevo credentials are configured manually outside this workspace.

## 10. Authentication Security Upgrade (Email Validation, HIBP Breach Detection, Google OAuth/OIDC)

- **Advanced Email Validation (`server/src/utils/emailValidator.js`, `POST /api/auth/validate-email`, `RegisterPage.jsx`, `invitation.controller.js`):**
  - Enforced RFC-aligned syntax/length limits, consistent `trim().toLowerCase()` normalization, disposable email domain rejection (including subdomains), non-mutating provider typo suggestions, and bounded `node:dns/promises` MX + `A`/`AAAA` SMTP fallback verification with graceful timeout/network handling and anti-enumeration rate limiting.
- **Compromised Password Detection (`server/src/utils/pwnedPassword.js`, `POST /api/auth/check-password`, `PasswordInput.jsx`):**
  - Integrated Have I Been Pwned Pwned Passwords range API (`SHA-1` local hashing, 5-hex prefix only, `Add-Padding: true`, `4000ms` timeout) across `register`, `reset-password`, `change-password`, and `set-password`, explicitly surfacing `unavailable` without falsely claiming `safe` when unreachable.
- **Google OAuth 2.0 / OIDC (`server/src/utils/googleOAuth.js`, `OAuthTransaction.js`, `auth.controller.js`, `User.js`, `LoginPage.jsx`, `RegisterPage.jsx`, `AccountSecurityPage.jsx`):**
  - Implemented Authorization Code + `S256` PKCE + single-use hashed `state` + HttpOnly `ws_oauth_tx` cookie + `nonce` + RS256 JWKS signature/issuer/audience/expiry/verified-email verification; supports passwordless Google accounts, invitation `?next=` preservation, authenticated Google linking (`POST /api/auth/google/link/start`) without email-only auto-takeover, safe password creation (`POST /api/auth/set-password`), and password-verified unlinking (`POST /api/auth/google/unlink`) guarded against locking out Google-only accounts.
- **Verification:** Added backend regression tests (`server/tests/auth-hardening.test.js`) with mocked DNS, mocked HIBP range responses, and an in-memory RSA-2048 keypair for Google ID token verification, plus frontend UI tests (`client/src/features/auth/accountSecurity.test.jsx`). Live external Google OAuth and live HIBP requests were not executed against production Google/HIBP services in this offline test environment.
