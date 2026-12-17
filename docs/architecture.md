# WorkSphere Architecture Overview (Phases 4–7)

This document complements [phase2-architecture.md](phase2-architecture.md) and [phase3-architecture.md](phase3-architecture.md) by covering Phases 4 through 7 and account security.

## Phase 4 — Projects, Dependencies & Task Lifecycle

- **Progress & Status Tracking:** Project progress (`totalTasks`, `completedTasks`, `progress`) is computed dynamically from `Task` documents in `server/src/services/taskService.js` rather than stored denormalized counters.
- **Dependencies & Completion Gates:** `Task.dependencies` references same-project, same-organization tasks. `validateDependencies` performs cycle detection via DFS before saving. Transitioning a task to `done` runs `assertCanComplete`, returning `409 INCOMPLETE_DEPENDENCIES` with `data.incompleteDependencies` if any prerequisite is not `done`.
- **Safe Task Deletion:** Deleting a task pulls its ID from `dependencies` of all remaining tasks in that project.

## Account Security (Password Policy, Reset, Verification)

- **Password Policy (`server/src/utils/passwordPolicy.js` & `client/src/features/auth/utils/passwordPolicy.js`):** 8–128 characters (over-long passwords rejected rather than silently truncated), uppercase, lowercase, digit, special character, and common-password denylist. Enforced on `register`, `reset-password`, `change-password`, and `set-password`; intentionally **not** enforced on `login` so legacy accounts are never locked out.
- **Compromised Password Detection (`server/src/utils/pwnedPassword.js`):** Integrates Have I Been Pwned Pwned Passwords range API via k-anonymity (`SHA-1` computed locally, only first 5 hex characters transmitted with `Add-Padding: true`, `4000ms` timeout). Never transmits or logs plaintext passwords or complete hashes; rejects compromised passwords (`400 COMPROMISED_PASSWORD`) and explicitly surfaces API unavailability (`status: "unavailable", safe: null`) without falsely claiming safety.
- **Advanced Email Validation (`server/src/utils/emailValidator.js`):** Normalizes (`trim().toLowerCase()`), validates RFC-aligned syntax and lengths (`<= 254` total, `<= 64` local, `<= 253` domain), blocks disposable domains, suggests common provider typos without auto-rewriting input, and checks bounded DNS MX + RFC 5321 `A`/`AAAA` fallback records without claiming mailbox existence or performing intrusive SMTP probing.
- **Google OAuth 2.0 / OIDC (`server/src/utils/googleOAuth.js` & `OAuthTransaction.js`):** Authorization code flow with `S256` PKCE, single-use hashed `state`, HttpOnly `ws_oauth_tx` browser-binding cookie, and `nonce`; verifies Google ID tokens cryptographically (`RS256` JWKS via Node native `createPublicKey`), `iss`, `aud`, `exp`, and `email_verified`. Stores immutable Google `sub` (`User.googleId`), never auto-links existing password accounts solely by email match, requires authenticated account linking and a local password before unlinking Google, and preserves invitation `?next=` flows.
- **Account Tokens (`server/src/models/AccountToken.js`):** Single-use SHA-256 hashed tokens with TTL (`PASSWORD_RESET_TTL_MIN`, `EMAIL_VERIFICATION_TTL_HOURS`) consumed atomically via `findOneAndUpdate({ usedAt: null, expiresAt: { $gt: now } })`.
- **Session Revocation:** Password reset revokes all active `RefreshSession` rows for the user; `change-password` revokes all other sessions and rotates the current session.
- **Mailer (`server/src/utils/mailer.js` & `server/src/utils/emailTemplates.js`):** Supports Brevo's HTTPS v3 transactional API (`https://api.brevo.com/v3/smtp/email` via `MAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `MAIL_FROM_NAME`, `MAIL_FROM_EMAIL`) for Render free-tier compatibility, preserves Nodemailer SMTP fallback (`MAIL_PROVIDER=smtp` / `SMTP_HOST` / `SMTP_URL`), uses `streamTransport` in non-production when unconfigured (and stays offline in `NODE_ENV=test` unless test-mocked), and sends branded HTML + plain-text emails for password resets, email verification, and organization invitations without logging keys or tokens.

## Phase 5 — Leave Management & Workforce Coordination

- **Leave Lifecycle (`server/src/services/leaveService.js`):** Requires an active `Employee` profile in the active org, computes weekday business days (`totalDays`), prevents overlapping `pending`/`approved` dates (`409`), enforces direct-report scoping for Managers and org-wide scope for Admins, and prevents self-approval (`403`) or double-review (`409`).
- **Assignment Conflict Detection (`server/src/services/coordinationService.js`):**
  - **Hard conflicts (`400`):** Inactive employee profile (`employmentStatus === "inactive"`), or non-member/cross-org user (`400` via `assertUsersInOrg`).
  - **Soft conflicts (`409 ASSIGNMENT_CONFLICT` unless `confirmConflicts: true`):** Overlapping approved leave, `on-leave` status, `>40` open estimated hours, `>=8` open tasks, or existing overdue tasks.
- **Deterministic Recommendations:** Ranks org employees without external AI APIs using availability (`+40`/`-30`), workload (`+25`/`+10`/`-20`), overdue penalty, skill match (`+30` per matched skill), project membership (`+20`), and department match (`+10`).

## Phase 6 — Notifications, Role-Scoped Analytics & Audit Logs

- **Notifications (`Notification.js`, `notificationService.js`):** Persistent org- and recipient-scoped notifications triggered on task assignment, status updates, comments, and leave submissions/decisions. Daily overdue/upcoming deadline alerts are generated idempotently via `dedupeKey` (`upsert` with partial unique index) when notifications are queried/polled (30s interval in `AppShell.jsx`, no WebSocket dependency).
- **Analytics (`analyticsService.js`):** Single `/api/analytics` endpoint returning role-appropriate DB aggregations (`admin`: org-wide metrics + department/project distributions; `manager`: direct-report team workload, accessible projects, pending direct-report leave reviews; `member`: personal task progress, 7-day deadlines, leave summary).
- **Audit Logs (`AuditLog.js`, `auditService.js`):** Append-only Mongoose model (update/delete middleware hooks block mutations), Admin-only read access scoped to `req.organization._id`, and recursive metadata key sanitization stripping passwords, tokens, hashes, and cookies.

## Phase 7 — Frontend UI/UX Architecture

- **Design System (`client/src/index.css`):** CSS custom properties (`#172B4D` navy, `#0F766E` teal, `#F8FAFC` background, `#FFFFFF` cards, `#0F172A` text, `#64748B` muted, `#E2E8F0` borders) with responsive breakpoints for mobile (`375px`), tablet (`768px`), and desktop (`1280px` / `1440px`).
- **Shell & Feedback:** Collapsible sidebar + mobile slide-over drawer, sticky top bar with org switcher, notification bell popover, profile dropdown, reusable `ConfirmDialog`, `ToastProvider`, `LoadingSkeleton`, `EmptyState`, `ErrorState`, and `BarChartCard`.
