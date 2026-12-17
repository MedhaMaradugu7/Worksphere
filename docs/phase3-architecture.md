# WorkSphere Phase 3 — Employee & department management

Phase 3 adds organization-scoped **employee profiles**, **departments**, and a **reporting hierarchy** on top of the Phase 2 organization/membership model. An employee profile is workforce data about an existing user in one organization; it is not an account, a login, or an authorization role.

## Data model

- `server/src/models/Employee.js`
  - `employeeId` — administrator-supplied business identifier, unique **per organization** (compound index `{organization, employeeId}`), format `^[A-Z0-9][A-Z0-9-]{2,19}$`.
  - `user` + `organization` — one profile per user per organization (unique compound index).
  - `fullName`, `email`, `designation`, `phoneNumber`, `profileInfo`, `skills[]`, `joiningDate`.
  - `department` — ObjectId ref to `Department`, nullable (unassigned is valid).
  - `reportingManagerId` — ObjectId ref to `Employee`, nullable.
  - `employmentType` (`full-time|part-time|intern|contract`), `employmentStatus` (`active|on-leave|inactive`).
  - `employmentStatus` is administrative workforce state only. It is deliberately separate from `OrganizationMembership.status` and from authentication/session state: deactivating an employee profile never disables login or membership.
- `server/src/models/Department.js`
  - `name` (unique per organization, enforced case-insensitively in the service plus a compound unique index), `description`, optional `departmentHead` (Employee ref), `organization`, `createdBy`.
  - There is **no stored employee count**: counts are computed with `countDocuments` against the active organization, so they cannot drift.
- `server/src/models/Organization.js` is unchanged in shape for Phase 3 (Phase 2 slug generation restored after an accidental overwrite during early Phase 3 edits).

## Authorization (the part that matters)

`server/src/utils/permissions.js` remains the single server-side matrix:

| Capability | Admin | Manager | Employee (`member`) |
|---|---|---|---|
| Directory reads (`employee:view`, `department:view`) | ✅ | ✅ | ✅ (redacted for others) |
| Reporting reads (`reporting:view`) | ✅ | ✅ | ✅ (own hierarchy only) |
| Create/update employees, departments | ✅ | ❌ | ❌ |
| Assign reporting manager / department head | ✅ | ❌ | ❌ |
| Employment status changes / transfers | ✅ | ❌ | ❌ |
| Own profile personal fields (`/employees/me-profile` PATCH) | ✅ | ✅ | ✅ (phone/skills/profileInfo only) |

Key rules:

- **Administration is Admin-only.** Managers keep the Phase 2 operational set (`project:create`, tasks, etc.) and gain read-only workforce access — nothing more.
- **Department-head and reporting-manager assignments are data, never authorization grants.** Being someone's manager or a department head confers no permission anywhere in the codebase; all checks read `OrganizationMembership.role` via `req.membership`.
- **Employees see a redacted directory.** For other people's records, `phoneNumber` and `profileInfo` are stripped (`redactEmployeeForViewer` in `server/src/services/workforceService.js`). Your own record is always full.
- Every relationship is validated **inside the active organization**: the referenced user must hold an active membership; the department, reporting manager, and department head must belong to the same organization (and, for head/manager, be `employmentStatus: "active"`; a head must also belong to that department). Cross-organization IDs return `404` on reads and `400` on writes.
- **Circular reporting is prevented** by walking the proposed manager's chain upward (`validateReportingManager`); self-reporting is rejected explicitly.
- An employee cannot be moved to `on-leave`/`inactive` while they have direct reports (`409` — reassign first).
- A department with employees cannot be deleted (`409`); empty-department deletion is the only delete path. There is intentionally no employee-delete endpoint — `employmentStatus` is the lifecycle control.
- Transferring a department head out of their department clears the (now invalid) head assignment atomically with the transfer.

## API surface

All routes run `protect → resolveActiveOrg → requireOrganization` (Phase 2 server-side org resolution; client org hints are re-verified), then a permission gate, then Zod `.strict()` validation (`server/src/middleware/validate.js`).

- `POST /api/employees` · `GET /api/employees` (search, department/status/type/skill filters, pagination) · `GET /api/employees/:id` · `PATCH /api/employees/:id`
- `PATCH /api/employees/:id/employment-status` · `PATCH /api/employees/:id/transfer` · `PATCH /api/employees/:id/reporting-manager` · `GET /api/employees/:id/direct-reports`
- `GET /api/employees/candidates` (Admin: active members without a profile) · `GET/PATCH /api/employees/me-profile`
- `POST/GET /api/departments` · `GET/PATCH/DELETE /api/departments/:id` · `PATCH /api/departments/:id/head` · `GET /api/departments/:id/members`
- `GET /api/reporting/stats` (totals by employment status + department distribution, all computed per organization) · `GET /api/reporting/my-manager` · `GET /api/reporting/direct-reports/:id`

Responses use the existing `{ success, data, message? }` envelope. Frontend access goes through `client/src/features/workforce/api/workforceApi.js`; presentation permission helpers live in `client/src/features/workforce/permissions.js` and mirror — never replace — the server matrix.

## Frontend

- Routes (inside the authenticated + organization shell): `/employees`, `/employees/:id`, `/departments`, `/departments/:id`, `/my-profile`.
- Sidebar links for Employees / Departments / My Profile in `AppShell.jsx`; the Dashboard shows workforce statistics from `/api/reporting/stats`.
- All React Query keys are organization-scoped (`workforceQueryKeys`), so switching organizations never serves cached workforce data from the previous tenant. `/my-profile` returns a deliberate “no profile yet” empty state (404 from the API) instead of an error or a broken form.

## Tests

- `server/tests/phase3.test.js` (35 tests): profile CRUD, uniqueness (employee ID and user-per-org), cross-organization isolation, RBAC/403s, strict-field rejection, redaction, department counts/safe-delete/head rules, reporting cycles/self/cross-org/inactive-manager rejection, direct-reports scoping, workforce stats, org-switch scoping, and the retained invited-Manager project-creation regression.
- `client/src/features/workforce/workforce.test.jsx` + `workforceApi.test.js`: presentation permissions, API paths/query building, and the My Profile empty state.
- Full suite at handoff: server 77/77, client 15/15, production build passes. No Atlas data was migrated and no secrets were touched.

## Known tradeoffs

- `employee:delete` / `department:delete` permissions exist for Admin; department delete is implemented (empty-only), while employee lifecycle is status-based by design.
- Department-name uniqueness is enforced case-insensitively in the service; the DB index backstops exact concurrent writes.
- Reporting-chain validation walks ancestors per assignment (bounded by hierarchy depth); fine at current scale, revisit with a materialized path only if hierarchies grow very deep.
