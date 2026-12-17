# WorkSphere

**Enterprise Workforce & Project Operations Platform**

WorkSphere is a full-stack multi-tenant MERN platform that unifies organization management, role-based project execution, workforce directory & reporting hierarchies, leave-aware capacity coordination, transactional notifications, analytics, and audit logging inside strictly isolated organization workspaces.

- **Live Frontend (Vercel):** https://worksphere-sigma.vercel.app
- **Live Backend API (Render):** https://worksphere-o3qp.onrender.com
- **GitHub Repository:** https://github.com/MedhaMaradugu7/Worksphere

---

## Table of Contents

1. [Problem Statement & Proposed Solution](#1-problem-statement--proposed-solution)
2. [Core Features & Functionality](#2-core-features--functionality)
3. [Technology Stack](#3-technology-stack)
4. [Application Architecture & Folder Structure](#4-application-architecture--folder-structure)
5. [User Roles & Permissions](#5-user-roles--permissions)
6. [Setup & Installation](#6-setup--installation)
7. [Environment Variable Configuration](#7-environment-variable-configuration)
8. [Running Frontend & Backend](#8-running-frontend--backend)
9. [Testing Instructions & Verified Results](#9-testing-instructions--verified-results)
10. [Screenshots & Live Demonstration](#10-screenshots--live-demonstration)
11. [Security Implementations](#11-security-implementations)
12. [Known Limitations](#12-known-limitations)
13. [Code0 Development Experience](#13-code0-development-experience)
14. [Disclosure of Google Antigravity Usage](#14-disclosure-of-google-antigravity-usage)
15. [Additional Documentation](#15-additional-documentation)

---

## 1. Problem Statement & Proposed Solution

### Practical Problem

Growing teams and multi-project organizations often manage projects, HR profiles, leave schedules, and access permissions across disconnected tools. This creates three operational risks:

1. **Tenant & Permission Leaks:** Applications that store global user roles or trust client-supplied organization IDs risk cross-organization data exposure and privilege escalation.
2. **Schedule & Workload Blind Spots:** Assigning tasks without visibility into approved leaves, open task hours, or blocking dependencies causes unrealistic deadlines and overloaded team members.
3. **Credential & Onboarding Friction:** Weak password rules, breached passwords, disposable signups, fragile SMTP setups on cloud hosts, and unverified social logins undermine enterprise security.

### Proposed Solution

WorkSphere centralizes project execution and workforce coordination inside a multi-tenant workspace where:

- Every organization boundary and permission (`admin`, `manager`, `member` displayed as **Employee**) is resolved and enforced server-side per request.
- Task assignment integrates deterministic conflict checks against employee status, approved leave windows, and open workload thresholds.
- Account security pairs email deliverability checks, HIBP k-anonymity breach detection, PKCE Google OAuth 2.0/OIDC with explicit linking, and Brevo HTTPS transactional email delivery.

---

## 2. Core Features & Functionality

- **Multi-Tenant Organizations & Invitations:** Create workspaces, switch active organizations, manage member roles (with last-admin protection), and issue single-use expiring email invitations tied to the invited email address.
- **Project & Kanban Task Management:** Create, filter, archive, and delete projects; manage Kanban boards (`todo`, `in-progress`, `in-review`, `done`, `blocked`), task dependencies with cycle detection, completion gates (`409 INCOMPLETE_DEPENDENCIES`), comments, status history, My Tasks views, and dynamically aggregated project progress.
- **Workforce Directory, Availability & Privacy:** Maintain employee profiles, departments, department heads, and cycle-free reporting chains. Displays **Employment Status** (`Active`, `On leave`, `Inactive`) separately from live date-aware **Availability** (`Available`, `On Leave`, `Unavailable`), showing upcoming approved leave dates only to Admins, the employee themselves, and direct reporting managers.
- **Leave Management & Workforce Coordination:** Submit weekday-calculated leave requests (`casual`, `sick`, `earned`, `emergency`, `other`) with overlap checks, Manager direct-report / Admin org-wide approvals, self-approval guards, assignment conflict checks (hard rejections vs. confirmable soft warnings), and deterministic skill/availability candidate recommendations.
- **Notifications, Analytics & Audit Logs:** Organization-scoped notifications (30-second polling + daily deduplicated overdue/deadline reminders), real database-driven role-scoped analytics dashboards, and Admin-only append-only audit logs with metadata secret redaction.
- **Account Security & Enterprise UI:** Forgot/reset password, email verification, password policy strength meter + compromised-password detection, Google OAuth sign-in & authenticated linking/unlinking, local password creation for Google-only accounts, collapsible sidebar, mobile drawer navigation, toast notifications, and confirmation dialogs.

---

## 3. Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite 5, React Router 6, TanStack React Query 5, Axios, Lucide React |
| **Backend** | Node.js (v20.19.5+), Express 5, Mongoose 8, MongoDB Atlas, Zod 4 |
| **Auth & Security** | `jsonwebtoken` (JWT access + RS256 OIDC ID token verification), `bcryptjs`, `cookie-parser`, `helmet`, `cors`, `express-rate-limit`, Node `crypto` + `dns/promises` |
| **Email Delivery** | Brevo HTTPS v3 Transactional API (`fetch` over port 443), Nodemailer 10 (optional SMTP fallback + dev/test `streamTransport`) |
| **Testing** | Jest 30, Supertest 7, `mongodb-memory-server` 12, Vitest 3, React Testing Library, ESLint 9 |

---

## 4. Application Architecture & Folder Structure

WorkSphere uses an npm workspaces monorepo (`client` and `server`):

```text
Worksphere/
├── package.json                     # Workspace scripts (dev, build, test)
├── client/
│   ├── .env.example                 # Frontend API origin template
│   └── src/
│       ├── app/                     # App providers & React Router configuration
│       ├── features/
│       │   ├── analytics/           # Analytics API queries
│       │   ├── audit/               # Audit log API queries
│       │   ├── auth/                # AuthContext, API, PasswordInput, GoogleAuthButton, policies
│       │   ├── notifications/       # Notifications API & polling hooks
│       │   ├── organizations/       # Organization & invitation APIs
│       │   ├── projects/            # Project APIs & ProgressBar
│       │   ├── tasks/               # Task APIs & Kanban helpers
│       │   └── workforce/           # Employees, departments, leaves, coordination APIs & permissions
│       ├── layouts/AppShell.jsx     # Collapsible sidebar, mobile drawer, org switcher, bell, user menu
│       ├── pages/                   # 27 routed pages (Landing, Auth, Dashboard, Projects, Workforce, Audit, Security)
│       ├── shared/
│       │   ├── api/apiClient.js     # Axios client with single-flight refresh & CSRF double-submit
│       │   └── ui/                  # UiPrimitives, ConfirmDialog, ToastContext
│       └── index.css                # Design tokens (#172B4D navy, #0F766E teal, #F8FAFC background)
├── server/
│   ├── .env.example                 # Backend environment template (placeholders only)
│   ├── jest.config.js               # Jest timeout & test runner config
│   ├── src/
│   │   ├── app.js                   # Express 5 app, Helmet, CORS, rate limiters, CSRF, route mounting
│   │   ├── server.js                # Entry point connecting MongoDB before listening
│   │   ├── config/                  # env.js (Zod schema) & database.js (Mongoose connection options)
│   │   ├── controllers/             # 12 HTTP controllers (auth, org, invitation, project, task, workforce, leave, etc.)
│   │   ├── middleware/              # auth, organization resolution, csrf, validate (Zod), rateLimit, errorHandler
│   │   ├── models/                  # 14 Mongoose schemas (User, Organization, OrganizationMembership, OAuthTransaction, etc.)
│   │   ├── routes/                  # 13 modular Express routers
│   │   ├── scripts/migrate-orgs.js  # Dry-run/guarded legacy org backfill utility
│   │   ├── services/                # workforce, task, leave, coordination, notification, analytics, audit services
│   │   └── utils/                   # emailValidator, pwnedPassword, googleOAuth, mailer, emailTemplates, passwordPolicy, token, permissions
│   └── tests/                       # 9 Jest + Supertest integration test suites + shared MongoMemoryServer helpers
└── docs/
    ├── api.md                       # Endpoint reference
    ├── architecture.md              # Phases 4–7 & security architecture
    ├── phase2-architecture.md       # Multi-tenancy, session rotation & RBAC architecture
    ├── phase3-architecture.md       # Workforce & reporting hierarchy architecture
    ├── code0-usage.md               # Historical Code0 workflow & verification log
    └── antigravity-usage.md         # Antigravity continuation, bug fixes & verification log
```

### Request Security Pipeline

Every tenant-scoped API request executes:

```text
Request -> Helmet / CORS / Rate Limiter -> CSRF Double-Submit Check
  -> protect (HttpOnly JWT verification)
  -> resolveActiveOrg (verifies active OrganizationMembership & role)
  -> requirePermission(...) + strict Zod validation (.strict())
  -> Service / MongoDB query scoped by req.organization._id
```

---

## 5. User Roles & Permissions

Roles are stored per organization in `OrganizationMembership` (`member` is displayed in the UI as **Employee**). Department leadership (`departmentHead`) and `reportingManagerId` are organizational metadata only and do not grant administrative privileges.

| Capability | Admin | Manager | Employee (`member`) |
|---|---|---|---|
| Organization settings, member roles, invitations, audit logs | Yes | No | No |
| Employee & department CRUD, transfers, reporting assignments | Yes | Read directory | Read directory (self full profile; private fields redacted for peers) |
| Create/update projects & manage project members | Yes | Yes | View assigned projects only |
| Delete projects | Any org project | Own projects only | No |
| Create/assign/delete tasks & full task edits | Yes | Yes | Assigned task status updates & comments only |
| Submit & cancel own leave requests | Yes | Yes | Yes |
| Approve/reject leave requests | Org-wide (excluding self) | Direct reports only (excluding self) | No |
| View approved leave dates on employee profiles | All org employees | Self & direct reports | Self only |
| Coordination workload & employee recommendations | Yes | Yes | No |
| Analytics dashboard | Org-wide metrics | Team & accessible project metrics | Personal task & leave metrics |

---

## 6. Setup & Installation

### Prerequisites

- **Node.js `v20.19.5+`** (required for native `fetch`, WebCrypto/JWK support, and `mongodb-memory-server` compatibility)
- **npm** (comes with Node 20)
- **MongoDB** (MongoDB Atlas URI or local MongoDB instance)

### Installation

```bash
git clone https://github.com/MedhaMaradugu7/Worksphere.git
cd Worksphere
npm install
```

---

## 7. Environment Variable Configuration

Create `server/.env` from `server/.env.example` and `client/.env` from `client/.env.example`. Never commit real `.env` files (`.env` and `.env.*` except `!.env.example` are gitignored).

### Backend (`server/.env.example`)

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=your-mongodb-connection-string

# Frontend origins (Vercel origin first in production for emailed links)
CLIENT_URL=http://localhost:5173
CLIENT_URLS=
# Use "localhost" locally or "production-cross-site" when frontend (Vercel) & backend (Render) are on separate domains
COOKIE_MODE=localhost

# Strong independent signing secrets
JWT_ACCESS_SECRET=replace-with-a-long-random-secret
JWT_REFRESH_SECRET=replace-with-a-different-long-random-secret
ACCESS_TOKEN_TTL_MIN=15
REFRESH_TOKEN_TTL_DAYS=30
INVITATION_TTL_DAYS=7

# Transactional Email (Brevo HTTPS API — Render free-tier compatible)
# Options: auto | brevo | smtp | capture
MAIL_PROVIDER=brevo
BREVO_API_KEY=your-brevo-api-key-here
MAIL_FROM_NAME=WorkSphere
MAIL_FROM_EMAIL=no-reply@yourdomain.com

# Optional SMTP fallback (used when MAIL_PROVIDER=smtp or BREVO_API_KEY is unset)
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
MAIL_FROM=WorkSphere <no-reply@worksphere.local>

PASSWORD_RESET_TTL_MIN=30
EMAIL_VERIFICATION_TTL_HOURS=24

# Google OAuth 2.0 / OIDC (PKCE + state + nonce)
# Localhost callback: http://localhost:5000/api/auth/google/callback
# Render callback: https://your-worksphere-api.onrender.com/api/auth/google/callback
GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-oauth-client-secret
GOOGLE_CALLBACK_URL=http://localhost:5000/api/auth/google/callback
```

### Frontend (`client/.env.example`)

```env
# Local dev with Vite proxy can use /api or http://localhost:5000/api
# Vercel production should set: https://<your-render-backend>.onrender.com/api
VITE_API_URL=http://localhost:5000/api
```

---

## 8. Running Frontend & Backend

### Development Mode (Concurrent)

```bash
npm run dev
```

Or start each workspace separately:

```bash
# Backend API (http://localhost:5000)
npm run dev -w server

# Frontend Vite dev server (http://localhost:5173)
npm run dev -w client
```

### Production Build & Server Start

```bash
npm run build -w client
npm run start -w server
```

---

## 9. Testing Instructions & Verified Results

Ensure Node `v20.19.5+` is active before running tests:

```bash
# Backend integration tests (Jest + Supertest + MongoMemoryServer)
npm run test -w server -- --runInBand

# Frontend unit & component tests (Vitest + Testing Library)
npm run test -w client

# Frontend static lint & production bundle
npm run lint -w client
npm run build -w client
```

### Verified Automated Test Results

| Check | Result | Scope & Conditions |
|---|---|---|
| `npm run test -w server -- --runInBand` | **9/9 suites, 134/134 tests passed** | Covers Phases 1–6 API/RBAC/isolation (`api`, `phase2`–`phase6`), account security (`auth-security`), mocked Brevo HTTPS mailer (`brevo-mailer`), and email/HIBP/Google PKCE (`auth-hardening`) using local `MongoMemoryServer`. |
| `npm run test -w client` | **7/7 files, 32/32 tests passed** | Covers `AuthContext` session restoration, single-flight refresh (`apiClient`), account security & landing page logout (`accountSecurity`), task/workforce API helpers, and employee availability UI (`workforce`). |
| `npm run lint -w client` | **0 errors** | 4 pre-existing `react-refresh/only-export-components` warnings only. |
| `npm run build -w client` | **Passed** | Built production bundle cleanly (`2401` modules transformed). |

> **Mocked vs. Live External Services Note:** In automated backend tests (`brevo-mailer.test.js` and `auth-hardening.test.js`), external calls to Brevo, Have I Been Pwned, public DNS, and Google OAuth/JWKS are mocked/simulated (including an ephemeral in-memory RSA-2048 keypair for OIDC ID token signing) so suites run deterministically offline without sending real emails or hitting live quotas. Live production deployment (`https://worksphere-sigma.vercel.app` & `https://worksphere-o3qp.onrender.com`) was deployed and manually verified by the author.

---

## 10. Screenshots & Live Demonstration

Explore the live deployed application at **https://worksphere-sigma.vercel.app** (API health: `https://worksphere-o3qp.onrender.com/api/health`).

### Enterprise Landing Page
WorkSphere hero showcase featuring the `#172B4D` navy / `#0F766E` teal design system, authentication entry actions (**Sign In**, **Register**, **Create Organization Account**), and platform capability highlights.

![WorkSphere Landing Page](docs/screenshots/landing.png)

### Admin Analytics Dashboard
Organization-scoped live analytics showing total employees, departments, active/completed projects, task completion rate, overdue tasks, pending leave requests, department workforce distribution, project status distribution, active organization switcher, notification bell, and profile menu.

![Admin Analytics Dashboard](docs/screenshots/dashboard.png)

### Organization Projects Overview
Searchable, filterable project directory with status and priority badges, quick project creation, ownership attribution, and real-time completion progress bars computed from tasks.

![Organization Projects Overview](docs/screenshots/projects.png)

### Project Details & Kanban Task Board
Project workspace displaying team membership controls, inline task creation (`priority`, `assignee`, `due date`, `estimated hours`), assignee recommendation trigger, and multi-column Kanban task tracking (`To Do`, `In Progress`, `In Review`, `Completed`, `Blocked`) with status transitions and detail inspection.

![Project Details & Kanban Task Board](docs/screenshots/kanban.png)

### Employee Directory & Date-Aware Availability
Multi-filter workforce directory displaying employee IDs, designations, departments, reporting managers, and separate **Employment** (`Active` / `On leave` / `Inactive`) and live date-aware **Availability** (`Available` / `On Leave` / `Unavailable`) badges plus privacy-scoped upcoming leave visibility.

![Employee Directory & Availability](docs/screenshots/employees.png)

### Leave Management
Employee leave submission workflow supporting `casual`, `sick`, `earned`, `emergency`, and `other` leave types, leave history tracking, and Manager/Admin **Team Approvals** tab.

![Leave Management](docs/screenshots/leaves.png)

### Workforce Coordination Dashboard
Date-range availability matrix, department filter, open task/workload hour summaries, and tabbed **Team Workload** and deterministic **Assignee Recommendations** views.

![Workforce Coordination Dashboard](docs/screenshots/coordination.png)

### Organization Members & Role Administration
Organization member directory with search, role filtering, role badges (`admin`, `manager`, `Employee`), invite navigation, role reassignment dropdowns, and last-administrator removal protection.

![Organization Members & Role Administration](docs/screenshots/members.png)

---

## 11. Security Implementations

- **Session & Token Hardening:** Short-lived JWT access tokens (`access_token`) and opaque rotating refresh tokens (`refresh_token`) stored in `HttpOnly`, `SameSite` (`lax` locally / `none; secure` cross-site) cookies. Refresh tokens are SHA-256 hashed in MongoDB (`RefreshSession`) and claimed atomically; reuse revokes the entire token family.
- **CSRF Protection:** Double-submit `csrf_token` cookie verified against `X-CSRF-Token` using `crypto.timingSafeEqual` for authenticated state-changing requests.
- **Authorization & Anti-Escalation:** Server-side `OrganizationMembership` resolution on every tenant request, strict permission matrix (`server/src/utils/permissions.js`), and Zod `.strict()` schemas rejecting unknown fields (`role`, `organization`, `owner`) with `400`.
- **Password Policy & Breach Detection:** `bcryptjs` hashing (`cost 10`), 8–128 char complexity rules + common-password denylist on password creation/reset/change (never locking out legacy logins), and Have I Been Pwned k-anonymity range lookups (`SHA-1` local hash, 5-hex prefix only, `Add-Padding: true`, explicit `unavailable` reporting without falsely claiming safety).
- **Email & Invitation Safety:** Syntax/length checks, disposable-domain blocking, non-mutating typo suggestions, DNS MX + `A`/`AAAA` fallback without intrusive SMTP mailbox probing, anti-enumeration on forgot-password/email checks, and strict account-email ownership verification on invitation acceptance.
- **Google OAuth 2.0 / OIDC Hardening:** Authorization Code + `S256` PKCE (`code_verifier` stored server-side only), single-use hashed `state`, HttpOnly `ws_oauth_tx` browser-binding cookie, `nonce` verification, and cryptographic `RS256` ID token verification against Google's JWKS. Matches identities by immutable Google `sub` (`googleId`), never auto-links existing password accounts by email match alone, enforces local password creation before unlinking Google, and never auto-assigns Admin roles.
- **Governance & Transport Security:** `helmet`, strict origin-allowlisted CORS, per-endpoint rate limiters, generic `500` error handling with allowlisted error codes, sanitized mailer/API logs, and append-only `AuditLog` records with recursive secret redaction.

---

## 12. Known Limitations

- **In-Process Rate Limiting:** Express rate limiters (`server/src/middleware/rateLimit.js`) store counters in memory per server instance; horizontal multi-instance scaling would require swapping in a shared Redis store.
- **Polling Notifications:** Notifications use lightweight 30-second client polling and on-read deadline synchronization rather than WebSockets (`Socket.IO`).
- **Leave Day & Holiday Model:** `totalDays` counts Monday–Friday business days without regional public holiday calendars or accrual payroll balances.
- **Deterministic Workforce Recommendations:** Assignment scoring uses transparent rule-based heuristics (availability, open workload hours/tasks, skills, department, project membership) rather than external paid AI APIs.
- **DNS Validation Scope & HIBP Availability:** DNS `MX`/`A`/`AAAA` checks cannot prove individual mailbox existence (ownership still requires clicking the emailed verification link). When HIBP is temporarily unreachable, password checks surface `"unavailable"` explicitly and fall back to strong password policy enforcement rather than blocking all signups/resets.

---

## 13. Code0 Development Experience

[CodeZero (Code0)](docs/code0-usage.md) was used during Phases 1–3 and the start of Phases 4–5 before reaching its usage allowance. Work followed a plan-first workflow in which plans were reviewed before file changes and all generated behaviors were independently verified. Full historical notes remain preserved in [docs/code0-usage.md](docs/code0-usage.md).

### Specific Code0 Activities

1. **Repository Audit & Modular MERN Scaffold (Phase 1 — commit `571a028`):**
   - *How Code0 helped:* Inspected the empty server entrypoint and generated a structured plan (`~/.code0/plans/worksphere-modular-architecture.md`) creating the Express app, Mongoose models, auth/project/task controllers, routes, and client API scaffolding.
   - *Independently verified:* Ran `node --check server/src/server.js`, `npm run test -w server` (`5/5` tests), and `npm run build -w client`.
   - *Outcome:* Established the baseline Phase 1 modular MERN repository cleanly.

2. **Multi-Tenant Organizations, RBAC, Rotating Sessions & Invitations Plan & Execution (Phase 2):**
   - *How Code0 helped:* Audited Phase 1 auth gaps (7-day irrevocable JWTs, missing CSRF, global roles) and authored an 8-task dependency-ordered implementation plan (`~/.code0/plans/worksphere-phase2-org-rbac.md`) introducing `Organization`, `OrganizationMembership`, `RefreshSession`, double-submit CSRF, and single-use hashed invitations while excluding destructive production DB changes.
   - *Independently verified:* Reviewed the RBAC matrix, tenant-scoping middleware, and Phase 2 isolation/invitation test suites (`phase2.test.js`).
   - *Outcome:* Delivered full multi-tenant isolation and secure invitation acceptance without modifying existing Atlas data directly.

3. **Diagnosing & Fixing the Recurring `"Loading session…"` Race Condition (Phase 2 Follow-up):**
   - *How Code0 helped:* Traced why reloading `/dashboard` could hang on `"Loading session…"` or revoke active sessions under React StrictMode — uncovering missing `finally` termination on `/me`, duplicate refresh lanes bypassing `apiClient`, and non-atomic refresh rotation — and implemented an in-flight bootstrap promise plus atomic conditional `findOneAndUpdate`.
   - *Independently verified:* Verified regression coverage across 9 frontend `AuthContext`/`apiClient` tests and the concurrent refresh-reuse backend test (`51` total tests passing at that milestone).
   - *Outcome:* Eliminated session bootstrap hangs and false-positive token-reuse logouts while keeping StrictMode, CSRF, and rotation intact.

4. **Isolating & Verifying Invited Manager Project-Creation RBAC (Phase 2 Follow-up):**
   - *How Code0 helped:* Built an isolated reproduction script verifying the full Admin invite -> Manager registration -> invitation acceptance -> `POST /api/projects` sequence (`201`) to confirm backend membership roles rather than deprecated `User.role` governed authorization, removing the temporary test script afterward.
   - *Independently verified:* Re-ran the full automated test suite (`51` passing) and confirmed deprecated `User.role` had no effect on project permissions.
   - *Outcome:* Verified end-to-end Manager RBAC enforcement and cleared confusion caused by stale post-invite client state.

*(Code0 also initiated Phase 3 workforce features and partial Phase 4–5 scaffolds such as `LeaveRequest.js`, `AccountToken.js`, and early `MyTasksPage.jsx` before exhausting its allowance.)*

---

## 14. Disclosure of Google Antigravity Usage

After Code0 reached its usage limit, **Google Antigravity** was used to stabilize the codebase, complete remaining Phases 4–7 features, resolve production integration issues, and harden authentication. Every Antigravity contribution and verification run is transparently logged in [docs/antigravity-usage.md](docs/antigravity-usage.md):

- **Stabilization & Bug Fixes:** Fixed Node `v20.19.5` / `MongoMemoryServer` test timeouts, Express 5 read-only `req.query` validation (`req.validatedQuery`), error handler allowlisted error codes, organization-scoped query caching, and MongoDB Atlas legacy Phase 1 (`organization: null`) Kanban task retrieval & query optimization.
- **Completion of Phases 4–7:** Completed Phase 4 task editing/deletion/dependency cleanup, Phase 5 leave & coordination HTTP layers/UIs, employee date-aware availability & leave privacy visibility, Phase 6 notifications/role-scoped analytics/append-only audit logs, and Phase 7 responsive navy/teal SaaS UI redesign (including Landing Page sign-out).
- **Production Email & Auth Hardening:** Replaced SMTP-only assumptions with Brevo's HTTPS transactional email API for Render compatibility, added advanced email DNS/MX/disposable validation, integrated HIBP k-anonymity compromised password detection, and implemented Google OAuth 2.0/OIDC (PKCE + state + nonce + explicit account linking).

---

## 15. Additional Documentation

- [API Endpoint Reference](docs/api.md)
- [Architecture Overview (Phases 4–7 & Auth Hardening)](docs/architecture.md)
- [Phase 2 Architecture (Multi-Tenancy & Sessions)](docs/phase2-architecture.md)
- [Phase 3 Architecture (Workforce & Reporting)](docs/phase3-architecture.md)
- [Code0 Historical Usage Log](docs/code0-usage.md)
- [Antigravity Continuation & Verification Log](docs/antigravity-usage.md)
