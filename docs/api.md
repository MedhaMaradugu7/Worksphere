# WorkSphere API Reference

Base URL: `/api`  
Response envelope: `{ success: true, data, ... }` on success; `{ success: false, message, code?, data? }` on error.  
Cookie-authenticated mutations require `X-CSRF-Token` matching the `csrf_token` cookie (exempt: `login`, `register`, `refresh`, `forgot-password`, `reset-password`, `verify-email/confirm`).  
All tenant-scoped routes run `protect -> resolveActiveOrg -> requireOrganization` and validate inputs with strict Zod schemas.

## Authentication & Account Security (`/api/auth`)

| Method | Path | Auth / Gate | Description |
|---|---|---|---|
| POST | `/auth/register` | Public (rate-limited) | Register user (password policy enforced); sets auth + CSRF cookies |
| POST | `/auth/login` | Public (rate-limited) | Timing-equalized login; sets auth + CSRF cookies |
| POST | `/auth/refresh` | Refresh cookie | Atomic rotating refresh token; revokes family on reuse |
| POST | `/auth/logout` | CSRF | Revokes refresh session & clears cookies |
| GET | `/auth/me` | `protect` | Returns user, organizations, activeOrganization |
| POST | `/auth/forgot-password` | Public (rate-limited) | Generic 200 response; emails single-use hashed reset token |
| POST | `/auth/reset-password` | Public (rate-limited) | Validates token + password policy, revokes all refresh sessions |
| PATCH | `/auth/change-password` | `protect` | Verifies current password, updates password, rotates current session & revokes others |
| POST | `/auth/verify-email/request` | `protect` (rate-limited) | Sends email verification link |
| POST | `/auth/verify-email/confirm` | Public (rate-limited) | Consumes single-use verification token & sets `emailVerifiedAt` |
| GET | `/auth/providers` | Public | Returns configured auth capabilities (`googleEnabled`) |
| POST | `/auth/validate-email` | Public (rate-limited) | Syntax, disposable domain, typo suggestion, and DNS MX/A validation (anti-enumeration) |
| POST | `/auth/check-password` | Public (rate-limited) | k-anonymity HIBP breach check (`clean` \| `compromised` \| `unavailable`) |
| POST | `/auth/set-password` | `protect` + CSRF | Creates local password for Google-only accounts (policy + breach check) |
| GET | `/auth/google/start` | Public (rate-limited) | Initiates Google OAuth 2.0 + PKCE + state + nonce login/register flow |
| GET | `/auth/google/callback` | Public (rate-limited) | Validates PKCE/state/nonce & RS256 ID token; creates session or completes linking |
| POST | `/auth/google/link/start` | `protect` + CSRF | Initiates authenticated Google linking (`OAuthTransaction` bound to caller) |
| POST | `/auth/google/unlink` | `protect` + CSRF | Password-verified Google unlink (blocked if user has no local password) |

## Organizations & Invitations (`/api/organizations`, `/api/invitations`)

- `GET /organizations` · `POST /organizations` · `POST /organizations/switch`
- `GET /organizations/:orgId` · `PATCH /organizations/:orgId` (`org:update`)
- `GET /organizations/:orgId/members` · `PATCH /organizations/:orgId/members/:userId` (`org:members:manage`) · `DELETE /organizations/:orgId/members/:userId`
- `POST /organizations/:orgId/invitations` · `GET /organizations/:orgId/invitations` · `DELETE /organizations/:orgId/invitations/:id`
- `GET /invitations/:token/preview` · `POST /invitations/accept` (requires matching account email)

## Projects & Tasks (`/api/projects`, `/api/tasks`)

- `POST /projects` (`project:create`) · `GET /projects?search&status&priority&owner`
- `GET /projects/:id` · `PATCH /projects/:id` (`project:update`) · `DELETE /projects/:id` (`project:delete`, Admin any or Manager own)
- `POST /projects/:projectId/tasks` (`task:create`, runs dependency & assignment conflict checks)
- `GET /projects/:projectId/tasks` (includes `overdue` and `blockedBy` flags)
- `GET /tasks/my?search&status&projectId&overdue`
- `PATCH /tasks/:id` (Assignee Employee: `status` only; Manager/Admin: full fields + `confirmConflicts` + `dependencies`; `409 INCOMPLETE_DEPENDENCIES` if deps unfinished)
- `DELETE /tasks/:id` (`task:delete`; removes deleted ID from dependent tasks)
- `POST /tasks/:id/comments` (project participant or assignee)

## Workforce & Reporting (`/api/employees`, `/api/departments`, `/api/reporting`)

See [docs/phase3-architecture.md](phase3-architecture.md) for full details.

## Leave Management & Coordination (`/api/leaves`, `/api/coordination`)

- `POST /leaves` (`leave:request`) — Submit leave (`casual|sick|earned|emergency|other`), computes Mon–Fri `totalDays`, rejects overlapping pending/approved ranges (`409`).
- `GET /leaves/my` (`leave:view-own`) — Caller's leave history in active org.
- `GET /leaves/review?status&leaveType&search` (`leave:review`) — Admin: org-wide; Manager: direct reports only.
- `PATCH /leaves/:id/review` (`leave:review`) — `{ decision: "approved"|"rejected", reviewerRemarks? }`; blocks self-approval (`403`), non-direct-report Manager (`403`), repeated review (`409`).
- `PATCH /leaves/:id/cancel` (`leave:view-own`) — Owner or Admin; blocks past approved / already processed (`409`).
- `GET /coordination/availability?from&to&date&departmentId` (`employee:view`) — Date-aware availability + open workload.
- `GET /coordination/workload?from&to&departmentId` (`task:assign`) — Open tasks, estimated hours, overdue count, overload warning (`>40h` or `>=8 tasks`).
- `GET /coordination/recommendations?projectId&departmentId&skill&from&to` (`task:assign`) — Deterministic candidate ranking with transparent scoring reasons.

## Notifications, Analytics & Audit Logs (`/api/notifications`, `/api/analytics`, `/api/audit-logs`)

- `GET /notifications?page&limit&unread` (`notification:view`) — Syncs daily deduplicated deadline/overdue alerts and returns paginated notifications + `unreadCount`.
- `PATCH /notifications/:id/read` · `PATCH /notifications/read-all` (`notification:view`)
- `GET /analytics` (`analytics:view`) — Role-scoped DB statistics (`admin`, `manager`, `member`).
- `GET /audit-logs?page&limit&search&action&entityType&from&to` (`audit:view`, Admin-only) — Append-only org-scoped activity trail.
