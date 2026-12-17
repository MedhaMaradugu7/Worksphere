# WorkSphere Phase 2 — Architecture & security decisions

Phase 2 makes WorkSphere multi-tenant: **organizations** own projects and tasks; **memberships** carry per-organization roles; authentication uses short-lived access tokens backed by rotating, revocable refresh sessions. This document records the significant decisions and where they live in code.

## Roles & permissions

Roles live on `OrganizationMembership` (`admin | manager | member`), never on `User`. The legacy `User.role` field remains in the schema for one release (existing Atlas users stay readable) but is ignored at runtime and stripped from API responses.

The single server-side source of truth is `server/src/utils/permissions.js`:

| Capability | Admin | Manager | Member (Employee) |
|---|---|---|---|
| View org / members | ✅ | ✅ | ✅ |
| Update org settings | ✅ | ❌ | ❌ |
| Manage members & invitations | ✅ | ❌ | ❌ |
| Create project / task, assign | ✅ | ✅ | ❌ |
| Update project / manage its members | ✅ | ✅ (authorized projects) | ❌ |
| Delete project | ✅ any in org | ✅ own only | ❌ |
| Delete task | ✅ | ✅ (authorized projects) | ❌ |
| Update task status | ✅ | ✅ | ✅ own assigned tasks, status field only |

`member` is displayed as **Employee** in the frontend; code and API keep `member`. Project visibility remains owner-or-project-member (admins see all org projects) — org membership alone does not grant project access.

**Last-admin protection:** demoting or removing the sole active `admin` membership returns `409` (`OrganizationMembership.countActiveAdmins`).

## Authentication & refresh tokens

- Access token: JWT, 15 minutes (`ACCESS_TOKEN_TTL_MIN`), httpOnly cookie `access_token`. Stateless verification in `middleware/auth.js#protect`; `TOKEN_EXPIRED` error code lets the client refresh exactly once.
- Refresh token: opaque 32-byte random value, httpOnly cookie `refresh_token`, 30 days (`REFRESH_TOKEN_TTL_DAYS`). Only its **SHA-256 hash** is stored (`RefreshSession.tokenHash`, unique, TTL-pruned).
- Sessions form a **family** per login (device). Every refresh rotates: old session revoked with `replacedBy` pointing at the new one. Presenting an already-rotated token revokes the entire family — reuse is treated as theft.
- Logout revokes the current refresh session server-side and clears all cookies. A leaked access token therefore lives at most 15 minutes; a leaked refresh token dies on rotation-reuse.
- Login is timing-equalized: unknown emails still run a bcrypt comparison against a dummy hash.
- The client (`apiClient`) performs a **single-flight** refresh: concurrent 401s queue behind one `POST /api/auth/refresh`, replay once (per-request `_retry` flag), and never loop. Session restoration after a browser refresh works because `AuthContext` bootstraps via `refresh()` → `me()` using the refresh cookie alone.
- No token material ever appears in response bodies; `/me` returns user + organizations only.

## CSRF

Cookie-authenticated mutating requests require the double-submit pattern: the server issues a non-httpOnly `csrf_token` cookie at login, the client echoes it in `X-CSRF-Token`, and `middleware/csrf.js` compares in constant time. Safe methods and `login`/`register`/`refresh` are exempt (no ambient session to forge from; refresh is authorized by the httpOnly cookie itself). Failures return `403 CSRF_FAILED`.

## Deployment cookie & CORS modes

`COOKIE_MODE` (see `server/.env.example`):

- `localhost` (default): `SameSite=Lax`, `Secure` only when `NODE_ENV=production`.
- `production-cross-site` (Vercel frontend ↔ Render backend): `SameSite=None; Secure`, and auth cookies use the `__Host-` prefix (which requires `Secure`, `Path=/`, no `Domain`).

CORS accepts an allow-list from `CLIENT_URLS` (comma-separated) falling back to `CLIENT_URL`, always with credentials. Refresh works cross-site because browsers send `SameSite=None` cookies on credentialed cross-site POSTs to the allow-listed origin.

## Organization isolation

- The active organization is resolved **server-side on every request** (`middleware/organization.js#resolveActiveOrg`): the `X-Organization-Id` header is honoured only with a verified active membership; otherwise `User.activeOrganizationId`; otherwise the user's first membership. Client-supplied IDs are never trusted.
- `Project.organization` and `Task.organization` are set server-side at creation (tasks copy from their project) and are immutable through the API — strict Zod bodies reject them, along with `owner`, `role`, and any other unknown field.
- Authorization = organization match **AND** (admin ∨ owner ∨ project member) **AND** role permission. Cross-organization IDs return `404`, indistinguishable from nonexistent resources.
- Every user ID written to `members`/`assignee` must hold an active membership in the same organization (`assertUsersInOrg` → `400` otherwise).
- Legacy projects/tasks without an organization (pre-migration) are visible only to their owner until backfilled — never silently shared.

## Invitations

`Invitation` stores only the SHA-256 hash of a 32-byte random token, plus email, role, org, creator, and a 7-day expiry. Admins create/revoke/list; the raw token is returned **once** at creation (development copy-link flow: `CLIENT_URL/invitations/accept?token=…`). Acceptance requires an authenticated user whose account email equals the invitation email; the role is fixed by the invitation and cannot be altered by the recipient. Re-inviting the same email revokes the prior pending invitation. Expired → `410`, reused/revoked → `400`, email mismatch → `403`.

## Legacy data migration

`server/src/scripts/migrate-orgs.js` is **dry-run by default**: it prints one proposed organization per project owner (owner = admin, non-owner members = Employee), flags members who also own projects for manual review (no auto-merge), and lists project-less users for onboarding. `--apply` additionally requires `MIGRATE_CONFIRM=yes`, is idempotent, and only adds organizations/memberships/`organization` refs — it never deletes. Take an Atlas backup before applying; the script is not executed by automation.

## Input validation

All request bodies are Zod `.strict()` (`middleware/validate.js`). Unknown fields — including `role` on register, `organization`/`owner` on project/task writes, and `role` on invitation accept — are rejected with `400`. This is the primary anti-privilege-escalation control at the boundary; server-side role matrices are the enforcement layer behind it.

## Rate limiting

General API limiter (200/15min) plus a stricter credential limiter (30/15min) on login/register/refresh (`app.js`). The `express-rate-limit` named import (`{ rateLimit }`) is used throughout.

## Known tradeoffs

- Access tokens remain valid until their 15-minute expiry after logout (stateless JWT); refresh revocation bounds the damage.
- Roles are read from the membership row per request (one indexed lookup) rather than embedded in the JWT — no stale-role window at the cost of one query.
- Phase 1's single `token` cookie no longer works: existing sessions must log in once after deploying Phase 2.
