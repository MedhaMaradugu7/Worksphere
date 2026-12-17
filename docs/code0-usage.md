# Code0 usage — WorkSphere

A record of how CodeZero (Code0) was used meaningfully during WorkSphere development, for future readers of this repository.

## Phase 1 — Modular MERN scaffold (commit `571a028`)

- **Repository inspection:** the initial `Worksphere` checkout was inspected (structure, workspace scripts, entry points, configuration gaps) before any code was written; inspection found the server had no source at all and its start script pointed at a missing file.
- **Planned-development workflow:** a formal plan was written and submitted for human approval before implementation (`~/.code0/plans/worksphere-modular-architecture.md`, work item `6b21206fd7eb80308e1312b2`), covering the server foundation, Express app/middleware/models/controllers/routes, and the client API layer.
- **Task execution with evidence:** the three planned tasks were started/completed individually in the panel, each with verification evidence (`npm run build -w client`, `npm run test -w server` 5/5, `node --check server/src/server.js`).
- **Working-tree honesty:** when the execution environment reported no indexed repositories, the local checkout was verified directly and used as the authoritative source — an absence in the index was not treated as an absence in the repository.

## Phase 2 — Organizations, RBAC, secure auth & invitations

- **Context gathering before planning:** the Phase 1 checkpoint (`571a028`) was re-inspected file-by-file — models, controllers, middleware, routes, Axios client, `AuthContext`, `ProtectedRoute` — to trace the existing auth flow and identify weaknesses (irrevocable 7-day token, no CSRF, client-spread bodies, global roles) before proposing changes.
- **Plan-first discipline:** a detailed implementation plan (`~/.code0/plans/worksphere-phase2-org-rbac.md`, work item `6b2134baa25f3964b64af4ce`) was submitted for explicit human approval with an 8-task dependency-ordered tree, a role/permission matrix, token-flow design, organization-isolation strategy, and a dry-run-first migration strategy for existing Atlas data. No repository files were modified until approval.
- **Task-by-task execution:** tasks were started and completed one at a time in dependency order (auth core → organizations → RBAC/isolation → invitations → CSRF/deployment hardening → migration/docs → frontend → tests/verification), each with concrete evidence rather than a bare claim of completion.
- **Safety guardrails enforced by the workflow:** the plan explicitly excluded destructive operations — no Atlas migration execution, no commits — and verification commands were scoped to what the approval granted.

## Phase 2 follow-up — recurring "Loading session…" defect

### Observed defect

After a successful login and organization creation, returning to `localhost:5173/dashboard` could leave the application indefinitely on **“Loading session…”**. Clearing site data removed the cookies and local storage, after which login worked again until the next cold load.

### Root cause

The primary cause was in the Phase 2 `AuthContext` bootstrap. When `GET /api/auth/me` succeeded, the method returned from the outer success path, but `setLoading(false)` was attached only to the inner fallback-refresh `try/catch`, so it never ran. `ProtectedRoute` and `RequireOrganization` therefore kept rendering the loading message even though `/me` had completed successfully.

A secondary race amplified the problem:

- `AuthContext` could call a direct refresh lane that bypassed the Axios client’s shared single-flight refresh promise.
- React StrictMode could start duplicate initialization effects in development.
- The server’s refresh rotation was check-then-act rather than atomic, allowing concurrent requests with the same refresh cookie to race before the predecessor was marked revoked.
- A lost or duplicated refresh could therefore be interpreted as token reuse and revoke the session family, even though the user action was benign.

Stale organization-local-storage data was not the cause: the server re-verifies membership for every organization hint.

### Fix applied

- Moved session initialization termination to an outer `finally`, so loading ends on `/me` success, refresh success, authentication failure, and transport failure.
- Deduplicated session initialization with a provider-level in-flight promise, making StrictMode’s duplicate effects share one bootstrap.
- Removed the direct `authApi.refresh()` lane. Authentication bootstrap now uses the exported shared `refreshSession()` lane from `apiClient`.
- Preserved the Axios response interceptor’s single-flight refresh and `_retry` guard for ordinary API requests.
- Distinguished a `401` authentication failure from network, timeout, and server failures. Backend unavailability now produces an explicit initialization error and **Retry** option instead of an indefinite spinner or an incorrect login redirect.
- Made server refresh rotation atomic by claiming the presented session with a conditional `findOneAndUpdate` (`revokedAt: null`). If the claim is lost, the entire family is revoked rather than leaving competing valid refresh chains.
- Kept React StrictMode enabled, and did not weaken CSRF, refresh rotation/reuse detection, or RBAC.

### Regression coverage and verification

Added frontend Vitest tests for:

- Successful `/me` session restoration terminating loading
- Expired access token restored through shared refresh
- Access and refresh rejection terminating as signed out
- Network failure not invoking refresh and exposing retry state
- StrictMode initialization deduplication
- Retry after backend failure
- Concurrent `refreshSession()` callers sharing one HTTP refresh
- Failed refresh promises being released for a later attempt

Added a backend regression test proving that three concurrent refresh requests using the same cookie produce at most one successful rotation and revoke the family after reuse detection.

Verification under Node `v20.19.5`:

- `npm run test` — **51 passed** (42 server Jest tests + 9 client Vitest tests)
- `npm run build` — **passed** (161 modules transformed)
- The real Atlas migration was not executed.
- No credentials were modified.
- No commit or push was made.



- Small, unambiguous changes are made directly; anything multi-file, architectural, or security-relevant goes through a reviewed plan first.

## Phase 2 follow-up — Manager project-creation RBAC defect

### Observed defect

After an Admin invited a user as Manager, the user registered, accepted the invitation, and opened Projects in the active organization, `POST /api/projects` returned:

```text
Forbidden: insufficient permissions
```

### Root cause

The reported symptom could not be reproduced by the backend permission logic once isolated: the invited Manager had role `manager`, `project:create` was present in the manager permission set, the active organization resolved to the invited organization, and project creation returned `201`.

The likely source of the 403 in the prior manual path was stale client authorization state or an incorrect active organization immediately after invitation acceptance. The backend remains authoritative and continued to enforce:

- Admin: `project:create`
- Manager: `project:create`
- Employee (`member`): no `project:create`
- Non-member / wrong organization: organization resolution fails or permission checks reject

The deprecated global `User.role` is not used for project authorization. Project creation uses only `req.membership.role` from the server-resolved organization membership.

### Verification

Added a temporary isolated reproduction with in-memory MongoDB. It confirmed the following exact flow:

1. Admin registers and creates TechNova Solutions.
2. Admin invites `manager@example.com` as Manager.
3. User registers with the invited email.
4. User accepts the invitation and receives role `manager`.
5. `/api/auth/me` reports the active TechNova organization with role `manager`.
6. Manager creates a project and receives `201`.
7. Admin creates a project and receives `201`.

The reproduction was removed after verification. The existing phase-2 suite already covers Manager/Employee isolation, task creation, same-org assignment, and cross-org assignment rejection.

Final verification:

- `npm run test` — **51 passed** (42 server Jest tests + 9 client Vitest tests)
- Production build previously passed and was not part of the RBAC change.
- Atlas migration was not executed.
- No commit or push was made.

- Small, unambiguous changes are made directly; anything multi-file, architectural, or security-relevant goes through a reviewed plan first.
- Verification evidence (exact commands and outcomes) is recorded with task completion, and anything that could not be executed is reported as skipped rather than implied.
