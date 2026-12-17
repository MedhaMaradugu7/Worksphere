# WorkSphere

Enterprise Workforce & Project Operations Platform.

## Technology Stack

- **Frontend:** React 18, Vite, React Router, TanStack Query, Axios, Lucide Icons
- **Backend:** Node.js (v20+), Express 5, Mongoose (MongoDB), Zod, JWT + Cookie Sessions, Nodemailer
- **Testing:** Jest + Supertest + mongodb-memory-server (backend), Vitest + Testing Library (frontend)

## Features by Phase

- **Phase 1** — Modular MERN scaffold: authentication, projects, tasks.
- **Phase 2** — Multi-tenant organizations with per-organization roles (`admin` / `manager` / `member` shown as Employee), rotating refresh sessions with reuse detection, double-submit CSRF protection, and email invitations. See [docs/phase2-architecture.md](docs/phase2-architecture.md).
- **Phase 3** — Employee profiles, departments, reporting hierarchy, private-field redaction, and workforce stats scoped to the active organization. See [docs/phase3-architecture.md](docs/phase3-architecture.md).
- **Phase 4 & Account Security** — Project priority & progress computation, search/filters, task dependencies & completion gates (`409`), comments, status history, Kanban & My Tasks, plus password policy, forgot/reset password, change password, and email verification.
- **Phase 5** — Leave management (submit, cancel, direct-report Manager / org-wide Admin review), date-aware availability, workload tracking, task-assignment conflict checks (hard reject / soft confirm), and deterministic employee recommendations.
- **Phase 6** — Persistent org-scoped notifications (polling + deadline alerts + duplicate prevention), role-scoped DB analytics, and Admin-only append-only audit logs.
- **Phase 7** — Enterprise SaaS UI/UX (`#172B4D` navy / `#0F766E` teal design system), landing page, collapsible sidebar & mobile drawer, top bar org switcher, notification bell, profile dropdown, charts, confirmation dialogs, and responsive layouts.

## Setup & Development

Prerequisites: **Node.js v20.19.5+** (required by `mongodb-memory-server` / `webidl-conversions`).

1. Install dependencies:

```bash
npm install
```

2. Configure environment variables:
   - Copy `server/.env.example` to `server/.env` and set `MONGODB_URI`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET`.
   - For transactional email delivery (recommended on Render free tier where outbound SMTP ports are restricted), set:
     - `MAIL_PROVIDER=brevo`
     - `BREVO_API_KEY=<your-brevo-api-key>`
     - `MAIL_FROM_NAME=WorkSphere`
     - `MAIL_FROM_EMAIL=<verified-sender-email>`
   - Alternatively, optional `SMTP_*` variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` or `SMTP_URL`) remain supported. When unconfigured in local development/testing, emails are captured safely in memory via Nodemailer `streamTransport`.
   - Copy `client/.env.example` to `client/.env` (`VITE_API_URL=/api` for Vite proxy or your Render backend origin in production).

## Production Deployment (Vercel Frontend + Render Backend)

- **Frontend (Vercel):** Set `VITE_API_URL=https://<your-render-service>.onrender.com/api`.
- **Backend (Render):**
  - `NODE_ENV=production`
  - `COOKIE_MODE=production-cross-site`
  - `CLIENT_URL=https://<your-vercel-app>.vercel.app` (and/or `CLIENT_URLS=https://<your-vercel-app>.vercel.app`) — emailed verification, password-reset, and invitation links automatically resolve to this frontend URL.
  - `MAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `MAIL_FROM_NAME=WorkSphere`, `MAIL_FROM_EMAIL` — uses Brevo's HTTPS endpoint (`https://api.brevo.com/v3/smtp/email`) over port 443 without needing outbound SMTP connections.
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL=https://<your-render-service>.onrender.com/api/auth/google/callback` — enables Google OAuth 2.0 / OIDC sign-in, registration, and authenticated account linking (PKCE + state + nonce + RS256 JWKS verification). For localhost dev, set `GOOGLE_CALLBACK_URL=http://localhost:5000/api/auth/google/callback`.

3. Start frontend and backend in development:

```bash
npm run dev
```

## Testing & Verification

Run all backend and frontend tests (ensure Node v20+ is active):

```bash
npm run test -w server
npm run test -w client
npm run lint -w client
npm run build -w client
```

## Documentation

- [API Reference](docs/api.md)
- [System Architecture (Phases 4–7)](docs/architecture.md)
- [Phase 2 Architecture](docs/phase2-architecture.md)
- [Phase 3 Architecture](docs/phase3-architecture.md)
- [Code0 Usage Record](docs/code0-usage.md)
- [Antigravity Usage Record](docs/antigravity-usage.md)
