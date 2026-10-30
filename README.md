# CREAW MERL Portal

Back-office portal for CREAW's monitoring, evaluation, research and learning (MERL) work. Staff use it to review what field officers capture on the mobile app, follow participants through each pillar's programme, and run grants, reporting and administration.

It covers:

- **Overview:** the MERL dashboard and the field-submission review queue.
- **Pillars:** VAWG, WEE, SRHR, WROs and Skilling, each with its own summary and programme records. (The Leadership pillar exists in the data but is hidden from the portal.)
- **People:** participants and cross-pillar referrals.
- **Funding and reporting:** grants, projects, donors, organisation assessments and the donor reporting calendar.
- **Oversight:** the audit log, plus administration of users, roles and permissions, external providers, pipelines and lookup tables.

Built with **Next.js 16** (App Router), **React 19**, **TypeScript**, **Tailwind CSS 4**, **Zod 4** and **Vitest**.

> [!IMPORTANT]
> This Next.js version has breaking changes from older releases. Read [`AGENTS.md`](AGENTS.md) and the guides in `node_modules/next/dist/docs/` before changing framework code. For example, request interception lives in `src/proxy.ts`, not `middleware.ts`.

## Contents

- [Getting started](#getting-started)
- [Demo accounts (mock mode)](#demo-accounts-mock-mode)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Project layout](#project-layout)
- [How it works](#how-it-works)
- [Testing](#testing)
- [CI/CD and deployment](#cicd-and-deployment)

## Getting started

**Prerequisites:** Node.js 22 and Yarn 1 (`yarn@1.22.22`).

```bash
yarn install
cp .env.example .env.local
yarn dev
```

Open <http://localhost:3000>. Without a valid session, `/` sends you to `/login`. With one, it sends you to your workspace: straight into your pillar if it's the only one you can open, otherwise to the pillar picker at `/pillars`.

The defaults in `.env.example` run the portal in **mock mode**: no backend is needed, and every API call is answered by an in-process mock seeded with demo data.

## Demo accounts (mock mode)

Sign-in has two steps: a password, then a 6-digit verification code. In mock mode every active account uses:

| Field             | Value                              |
| ----------------- | ---------------------------------- |
| Username or email | e.g. `judy.mwangi`                 |
| Password          | `creaw-demo`                       |
| Verification code | `246810` (no SMS or email is sent) |

The login page shows these values in mock mode only. The seeded accounts cover a range of roles, which is useful for checking permission gating:

| Username          | Roles                                          | Scope           |
| ----------------- | ---------------------------------------------- | --------------- |
| `judy.mwangi`     | System Administrator                           | System-wide     |
| `grace.wanjiru`   | Head of MERL                                   | All pillars     |
| `lilian.otieno`   | Pillar Lead                                    | VAWG            |
| `samuel.ndegwa`   | Pillar Lead (acting), Grants & Finance Officer | WEE             |
| `dennis.kiprono`  | Case Officer, Grants & Finance Officer         | WEE             |
| `esther.mwangi`   | Pillar Lead                                    | SRHR            |
| `otieno.were`     | Pillar Lead, Grants & Finance Officer          | WROs            |
| `ann.kamau`       | Pillar Lead, Data Entry                        | Skilling        |
| `cynthia.chelimo` | Case Officer, Counsellor                       | VAWG            |
| `amina.wekesa`    | Case Officer                                   | VAWG            |
| `faith.kamau`     | Data Entry                                     | VAWG            |
| `mercy.chebet`    | Community Volunteer                            | SRHR            |
| `mary.njoroge`    | Portal Viewer (invited, cannot sign in)        | All (read-only) |
| `peter.mbugua`    | External Assessor (inactive, cannot sign in)   | WROs            |

Things to know when testing:

- `mercy.chebet` has no dashboard permission: she lands on SRHR's beneficiary registry, the one SRHR page her role opens, and `/dashboard` shows "Page not found".
- `lilian.otieno` (VAWG) and `samuel.ndegwa` (WEE) can each open one pillar, so they skip the picker; `judy.mwangi` sees every pillar plus the overview and Administration.
- Five wrong passwords lock an account for 15 minutes.
- **Forgot password?** requests and verifies a one-time code sent to the registered phone, then lets the user set a new password. Mock mode uses the demo OTP shown below the sign-in form.
- **Mock data lives in memory.** Edits, changed passwords and role changes last until the server restarts. Restarting `yarn dev` restores the seed data and signs everyone out. If permissions behave strangely after you've been editing roles in the admin pages, restart first.

## Configuration

All variables are read on the server at request time, so the same build or Docker image works in every environment.

| Variable                 | Default  | Purpose                                                                                                                                                                                                      |
| ------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PORTAL_API_MODE`        | `mock`   | `mock` answers every request in-process with no network calls. `live` sends the same requests to the backend. `hybrid` sends the routes in `PORTAL_API_LIVE_ROUTES` to the backend and the rest to the mock. |
| `PORTAL_API_BASE_URL`    | none     | Backend base URL. Required when `PORTAL_API_MODE` is `live` or `hybrid`.                                                                                                                                     |
| `PORTAL_API_LIVE_ROUTES` | none     | Hybrid mode only: comma-separated route prefixes the backend serves, e.g. `/auth,/admin/users`. A prefix matches whole path segments.                                                                        |
| `PORTAL_API_TIMEOUT_MS`  | `10000`  | Per-request timeout in live mode.                                                                                                                                                                            |
| `PORTAL_API_UTC_OFFSET`  | `+03:00` | Time zone used to read the auth API's token expiry times, which carry no offset (`2026-09-26 17:37:27`). Timestamps with an offset ignore it.                                                                |

Switching modes changes only the transport. Pages, components and Server Actions are the same in every mode.

**Hybrid mode** lets modules go live as the backend builds them. Sign-in happens on the backend; requests to mock routes then carry a mock session for the mock user with the same username (looked up once per access token through the backend's `/auth/me`). A backend user the mock seed doesn't know gets 401 on mock routes. Mock routes check the mock user's own roles, so a role change made through the backend shows in live screens straight away but not in mock-backed ones. To use the dev backend for sign-in, staff, roles, permissions and the audit log:

```bash
PORTAL_API_MODE=hybrid
PORTAL_API_BASE_URL=https://dev-creaw-merl-backend-service.egroup.co.ke/api/v1
PORTAL_API_LIVE_ROUTES=/auth,/admin/users,/admin/roles,/admin/permissions,/audit-logs
```

### Recreating the demo database

[`docs/sql/creaw.sql`](docs/sql/creaw.sql) is the current field-app schema and demo seed: it builds 53 tables and inserts seeded records, including typed mobile workflows, with no generic raw-form or `reference_list`/`reference_item` tables. Enum values are supplied by the backend. Pillar-exclusive tables use `vawg_`, `wee_`, `wros_` or `skilling_` prefixes; shared tables stay shared. It creates a separate database named `creaw_merl_platform`; run it only in a new development/demo database:

```bash
mysql -u <user> -p < docs/sql/creaw.sql
```

The script preserves hard-delete cascades for participant-owned records and prevents a participant from being enrolled in the same pillar more than once. It uses mock credentials and `mock://` document paths; it is not production data. The participant-linked `document` metadata cascades, but actual files in object storage and identifying data in retained audit records need corresponding application-level erasure handling.

For an existing database created from the previous expanded schema, back it up, select that database, and apply [`docs/sql/2026-10-25-pillar-prefixes-and-assessment.sql`](docs/sql/2026-10-25-pillar-prefixes-and-assessment.sql) once. It renames the pillar-specific and programme-activity tables/columns, drops `reference_item` and `reference_list` (including their stored enum values), and adds/backfills the separate proposed-assessment recommendation field; it does not reload seed data. Export any custom reference values you need before running it.

```bash
mysql -u <user> -p <database_name> < docs/sql/2026-10-25-pillar-prefixes-and-assessment.sql
```

[`docs/sql/2026-10-23-complete-rebuild.sql`](docs/sql/2026-10-23-complete-rebuild.sql) creates a separate `creaw_merl_seed` MySQL 8 database with the portal's current schema and 721 rows generated from the mock API seed. Run it only in a development/demo environment:

```bash
mysql -u <user> -p < docs/sql/2026-10-23-complete-rebuild.sql
```

If the schema is already imported into a database named `creaw`, load only the demo rows with [`docs/sql/2026-10-25-demo-seed-data.sql`](docs/sql/2026-10-25-demo-seed-data.sql):

```bash
mysql -u <user> -p creaw < docs/sql/2026-10-25-demo-seed-data.sql
```

The seed-only file is for empty tables and should be run once; it inserts explicit IDs and does not clear existing rows. It describes the earlier 44-table portal schema and does not include the field-app tables; use `docs/sql/creaw.sql` for the current expanded rebuild.

This is a reconstruction from the checked-in models, mock seed and migrations, not a recovery of the original schema dump or production records. The user rows deliberately contain placeholder password hashes, and document URLs use `mock://`; replace credentials and configure real OTP delivery and file storage before connecting a live service.

## Scripts

| Command             | Purpose                                               |
| ------------------- | ----------------------------------------------------- |
| `yarn dev`          | Start the development server                          |
| `yarn build`        | Create the production build (standalone output)       |
| `yarn start`        | Serve the production build                            |
| `yarn test`         | Run Vitest in watch mode                              |
| `yarn test:run`     | Run the Vitest suite once                             |
| `yarn lint`         | Run ESLint                                            |
| `yarn typecheck`    | Generate Next.js route types, then run `tsc --noEmit` |
| `yarn format`       | Format the codebase with Prettier                     |
| `yarn format:check` | Check formatting without writing (what CI runs)       |

Before pushing, run the same checks CI does:

```bash
yarn lint && yarn typecheck && yarn format:check && yarn test:run
```

## Project layout

```text
src/
├── app/
│   ├── (auth)/login/        Sign-in, verification code and password reset
│   ├── (portal)/            Authenticated routes inside the shared portal shell
│   └── page.tsx             Sends `/` to the dashboard or to login
├── features/<feature>/      Each feature's typed API, schemas, Server Actions and components
├── components/
│   ├── portal/              Shell, sidebar, header, navigation and notifications
│   ├── data-table/          Shared data table: sorting, paging and location filters
│   └── ui/                  Shared UI primitives (shadcn / Base UI)
├── lib/
│   ├── api/                 Transport interface, mock and live transports, client, logger
│   ├── mock-api/            Seed data, in-memory store and request handlers for mock mode
│   └── auth/                Sessions, tokens, effective permissions and the auth actions
├── types/                   Database row and API types
├── test/                    Shared test setup and cross-cutting tests
└── proxy.ts                 Session cookie check and access-token refresh before each request
docs/
└── api-contract.md          The full backend API contract
docker/                      Dockerfile, compose stack and its env template
```

## How it works

### API layer

The portal talks to one JSON REST API. [`docs/api-contract.md`](docs/api-contract.md) is the full reference for backend developers, covering every route, payload, error code and rule. In short:

- [`docs/backend-task-01-identity-access.md`](docs/backend-task-01-identity-access.md) turns the authentication and user/role/permission requirements into the first backend implementation task.
- Every response, success or failure, uses one envelope:

  ```json
  { "resultCode": 200, "success": true, "message": "OK", "data": {} }
  ```

- List endpoints return `{ "items": [], "page": 1, "pageSize": 20, "totalItems": 0, "totalPages": 0 }` as `data`.
- Responses are validated with Zod. Feature modules (`src/features/*/api.ts`) are the only callers of the transport.
- The mock in `src/lib/mock-api` implements the same contract, so mock and live mode behave the same way.

### Authentication

1. `POST /auth/login` checks the password and opens a verification challenge. It never returns tokens.
2. `POST /auth/otp/verify` checks the 6-digit code and returns an access and refresh token pair.
3. `GET /auth/me` returns the user, their roles and their effective grants.

Tokens are stored in HTTP-only cookies. `src/proxy.ts` redirects requests without a session to `/login`, and refreshes the short-lived access token shortly before it expires. Every portal layout and Server Action re-checks the session through `/auth/me`.

### Permissions

- Grants are resolved as `user_role → role → role_permission → permission`, each scoped to one pillar, or to all pillars when `pillarId` is `null`.
- The sidebar, notifications and pages show only what the user's grants allow. Pages the user can't open return "Page not found".

### Workspaces

After sign-in the user picks a workspace, and the sidebar shows that workspace's menu (`src/components/portal/navigation.ts`):

- **A pillar** (`/pillars/<pillar>/…`): its dashboard, its own work (VAWG legal cases, counselling and mediation; WEE grant applications; SRHR and Skilling sessions; Skilling trainees; WRO organisations, assessments and sub-grants), then beneficiaries, projects (with donors as a sub-page), referrals and field submissions, each limited to that pillar. A pillar card is enabled when the pillar's menu has a page the user may open, and leads to the first of them; the rest show as locked.
- **All-pillar overview** (`/dashboard` and the cross-pillar registers): offered when the user can open more than one pillar.
- **Administration** (`/admin/…`, `/audit`): users, providers, roles and permissions, pipelines, lookups and the audit log.
- Every mutation is a Server Action that checks the session and the permission on the server.

### Data rules

These follow from the shared MERL database schema (`merl-database-schema-mysql.sql`, kept outside this repository):

- Deletes are soft: they set `is_deleted`. No hard-delete path is exposed.
- A grant application moves `ACTIVE → PREPARED → REVIEWED → APPROVED`, with a different officer signing each step. Until approval, the officer due to sign the next step can decline it instead, with a required reason. Declining is final.
- Sensitive fields are masked by default. Revealing, downloading, exporting or changing them writes an audit entry.
- Server logs are structured and carry a correlation ID. They never contain credentials, tokens, contact details, identity numbers, notes, salaries or grant amounts.

## Testing

Tests use Vitest with jsdom and Testing Library. They sit next to the code they cover (`*.test.ts` / `*.test.tsx`), and cross-cutting tests live in `src/test/`.

```bash
yarn test:run                     # whole suite once
yarn test src/components/portal   # one folder, in watch mode
```

Modules that import `server-only` need `vi.mock("server-only", () => ({}))` at the top of the test file.

## CI/CD and deployment

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pull requests and pushes to `main` and `development`:

1. **test:** install, lint, type check, format check, unit tests, then a production build.
2. **build-and-push:** on pushes only, and only if `test` passed. It builds [`docker/Dockerfile`](docker/Dockerfile) and pushes it to Docker Hub:
   - `main` → `egrouptechlab/apps:creaw-admin-dashboard-production`
   - `development` → `egrouptechlab/apps:creaw-admin-dashboard-development`

The job needs the repository secrets `DOCKER_USERNAME` and `DOCKER_TOKEN`.

The image contains no environment settings. [`docker/docker-compose.yml`](docker/docker-compose.yml) runs it behind Nginx Proxy Manager, on the external `nginx-proxy-manager` network, and reads its settings from `stack.<env>.env` on the server. To set up a server:

1. Copy [`docker/stack.example.env`](docker/stack.example.env) to `stack.development.env` or `stack.production.env`, and fill in the values. These files are git-ignored. Never commit them.
2. Deploy with `ENV=development` or `ENV=production`.

Changing a value in the stack file only needs a container restart, not a new image.
