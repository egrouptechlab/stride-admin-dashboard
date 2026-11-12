# Onwards PSP Back Office

The staff web app for running the PSP: onboarding merchants, operating collections and payouts, and controlling the books. Four teams work in it, each in its own workspace, and every screen shows only what the user's permissions allow.

- **Onboarding:** merchants from first capture through KYB to live on collection and payout.
- **Collections:** money coming in: payment requests, paybill payments, suspense and merchant webhooks.
- **Payouts:** money going out on every rail, approvals that need a second person, and the float.
- **Finance:** the ledger: balances, statements, controls, reconciliation and adjustments.
- **Administration:** staff accounts, roles and channel access, and the audit log.

What each feature does is in [`docs/PSP Back-Office Portal — Feature Specification.md`](<docs/PSP Back-Office Portal — Feature Specification.md>); the API the portal codes against is [`docs/psp-api-contract.md`](docs/psp-api-contract.md); the services' schemas are in [`docs/sql/`](docs/sql).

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

Open <http://localhost:3000>. Without a valid session, `/` sends you to `/login`. With one, it sends you to your workspace: straight in if your roles open only one, otherwise to the workspace picker at `/workspaces`.

The defaults in `.env.example` run the portal in **mock mode**: no backend is needed, and every API call is answered by an in-process mock BFF seeded with invented data.

## Demo accounts (mock mode)

Sign-in has two steps: a password, then a 6-digit code. In mock mode every account uses:

| Field             | Value                              |
| ----------------- | ---------------------------------- |
| Username or email | e.g. `super.admin`                 |
| Password          | `onwards-demo`                     |
| Verification code | `123456` (no SMS or email is sent) |

The sign-in form is prefilled with `super.admin`, which can see but not edit roles, because nobody changes a role they hold; use `ian.mugo` to try role editing. The prefilled account holds every staff role so every back-office feature can be seen while it is built (it still can't approve its own work). There is also one account per PSP role, plus a second approver for maker-checker and accounts that can't sign in:

| Username         | Roles                                 | Shows                                                                         |
| ---------------- | ------------------------------------- | ----------------------------------------------------------------------------- |
| `super.admin`    | Every staff role (mock only)          | Every workspace, with every action                                            |
| `john.doe`       | PSP administrator, Auditor            | Every workspace (read-only) plus staff administration                         |
| `ian.mugo`       | PSP administrator                     | Administration only; edits roles in Roles & permissions (not his own)         |
| `brian.otieno`   | Onboarding officer                    | Onboarding                                                                    |
| `achieng.odera`  | Onboarding approver                   | Onboarding, with KYB decisions                                                |
| `kevin.mutua`    | Onboarding approver                   | A second approver, for maker-checker                                          |
| `faith.njeri`    | Collections agent                     | Collections                                                                   |
| `daniel.kiprop`  | Collections supervisor                | Collections, plus merchant profiles to assign collection fee plans            |
| `mercy.wambui`   | Payout operator                       | Payouts                                                                       |
| `joseph.mwangi`  | Payout approver                       | Payouts, plus merchant profiles to enable payouts and assign payout fee plans |
| `lucy.chebet`    | Payout approver                       | A second approver, for maker-checker                                          |
| `peter.omondi`   | Finance analyst                       | Finance                                                                       |
| `grace.akinyi`   | Finance controller                    | Finance, with adjustments and float funding                                   |
| `samuel.kariuki` | Auditor                               | Every workspace, read-only                                                    |
| `nancy.atieno`   | Payout operator, Finance analyst      | Two workspaces, so the picker                                                 |
| `tom.ochieng`    | Collections agent (suspended)         | Can't sign in                                                                 |
| `rose.nyambura`  | Finance analyst (back office blocked) | Right password, then "Back office access is blocked"                          |
| `alex.kimani`    | Onboarding officer (invited)          | Can't sign in until a password is set through "Forgot password?"              |
| `jane.wairimu`   | Merchant maker at Acme Traders        | Can't sign in to the back office                                              |

Things to know when testing:

- **Onboarding** (`/onboarding`) has a merchant at every stage: Tausi Pharmacy (captured), Kilele Coffee (in review, blocked by a document to review and a check to look at), Zawadi Crafts (ready for approval, but captured by `achieng.odera`, so only `kevin.mutua` can approve it), Simba Logistics (rejected), Jua Kali Solar (configuring) and four live merchants. A feature switched on waits a few seconds for its service to sync.
- **Merchant setup** (the Collection, Payout, Users and API keys tabs): Jua Kali Solar has a service but no paybill, so linking one makes it live. Acme Traders has two users (its director as admin and checker, `jane.wairimu` as maker) and two API keys (a live ERP key and a sandbox key unused since March). A settlement account number ending `0000` isn't found by name enquiry; ending `1111` comes back in another name.

- Five wrong passwords lock an account for 15 minutes.
- **Mock data lives in memory.** Changes last until the server restarts; restarting `yarn dev` restores the seed and signs everyone out.

## Configuration

All variables are read on the server at request time, so the same build or Docker image works in every environment.

| Variable                 | Default  | Purpose                                                                                                                                                                                                      |
| ------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PORTAL_API_MODE`        | `mock`   | `mock` answers every request in-process with no network calls. `live` sends the same requests to the backend. `hybrid` sends the routes in `PORTAL_API_LIVE_ROUTES` to the backend and the rest to the mock. |
| `PORTAL_API_BASE_URL`    | none     | Backend base URL. Required when `PORTAL_API_MODE` is `live` or `hybrid`.                                                                                                                                     |
| `PORTAL_API_LIVE_ROUTES` | none     | Hybrid mode only: comma-separated route prefixes the backend serves, e.g. `/auth,/staff`. A prefix matches whole path segments.                                                                              |
| `PORTAL_API_TIMEOUT_MS`  | `10000`  | Per-request timeout in live mode.                                                                                                                                                                            |
| `PORTAL_API_UTC_OFFSET`  | `+03:00` | Time zone used to read the auth API's token expiry times, which carry no offset (`2026-09-26 17:37:27`). Timestamps with an offset ignore it.                                                                |

Switching modes changes only the transport. Pages, components and Server Actions are the same in every mode.

**Hybrid mode** lets modules go live as the backend builds them. Sign-in happens on the backend; requests to mock routes then carry a mock session for the mock user with the same username (looked up once per access token through the backend's `/auth/me`). A backend user the mock seed doesn't know gets 401 on mock routes. Mock routes check the mock user's own roles, so a role change made through the backend shows in live screens straight away but not in mock-backed ones. For example, to use a dev BFF for sign-in, staff and the audit log only:

```bash
PORTAL_API_MODE=hybrid
PORTAL_API_BASE_URL=https://<dev BFF host>/api/v1
PORTAL_API_LIVE_ROUTES=/auth,/staff,/roles,/audit-logs
```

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
│   ├── (portal)/            Signed-in pages inside the portal shell: the workspace picker
│   │                        (/workspaces) and each workspace (/onboarding, /collections,
│   │                        /payouts, /finance, /admin)
│   └── page.tsx             Sends `/` to the user's workspace or to login
├── features/<module>/       Each feature's typed API, schemas, Server Actions and screens
├── components/
│   ├── portal/              Shell, sidebar, header, workspaces and navigation
│   ├── data-table/          Shared data table: sorting, paging, toolbars
│   └── ui/                  Shared UI: money, masked values, identifiers, timelines, dialogs…
├── lib/
│   ├── api/                 Transport interface, mock and live transports, client, logger
│   ├── auth/                Sessions, tokens, the permission catalogue and grant checks
│   ├── mock-api/            The mock BFF: seed, store and route handlers for mock mode
│   └── money.ts, time.ts    Whole-unit money and East Africa Time rules
├── types/                   API envelope and mock table types
├── test/                    Shared test setup and cross-cutting tests
└── proxy.ts                 Session cookie check and access-token refresh before each request
docs/
├── PSP Back-Office Portal — Feature Specification.md
├── psp-api-contract.md      The BFF contract the portal codes against
└── sql/                     identity, psp_collection, psp_payout and psp_ledger schemas
docker/                      Dockerfile, compose stack and its env template
```

## How it works

### API layer

The portal talks to one JSON API: the **portal BFF**, which checks permissions, writes the audit row and calls the owning service (identity, collection, payout, ledger). [`docs/psp-api-contract.md`](docs/psp-api-contract.md) is the full reference. In short:

- Every response uses one envelope: `{ "resultCode": 200, "success": true, "message": "OK", "data": {} }`, with `errorCode` and `errors` on failures.
- Lists return `{ items, page, pageSize, totalItems, totalPages }`, newest first by default.
- Money travels as decimal strings of whole units and is shown as `KES 12,500`; the portal never computes a fee.
- Every write carries an `Idempotency-Key`; every edit sends the version it was based on.
- Responses are validated with Zod. Feature modules (`src/features/*/api.ts`) are the only callers of the transport, and the mock in `src/lib/mock-api` implements the same contract.

### Authentication

1. `POST /auth/login` checks the password and opens a verification challenge. It never returns tokens. Only active staff accounts sign in, and a blocked back office channel is refused.
2. `POST /auth/otp/verify` checks the 6-digit code and returns an access and refresh token pair.
3. `GET /auth/me` returns the user, their roles and their effective grants.

Tokens are stored in HTTP-only cookies. `src/proxy.ts` redirects requests without a session to `/login` and refreshes the short-lived access token shortly before it expires. Every portal layout and Server Action re-checks the session through `/auth/me`.

### Permissions and workspaces

- Permission codes follow `psp.<area>.<action>` and come from platform roles (`src/lib/auth/catalog.ts`, from the spec's role table). The portal never creates roles.
- A workspace opens when the user holds its view permission; a menu item shows when they hold one of its permissions; pages the user can't open return "Page not found", and every Server Action checks again on the server.
- After sign-in, a user with one workspace goes straight in; anyone else picks at `/workspaces`.

### Data rules

- Phone, account and destination numbers are shown only masked; secrets never reach the browser.
- Times are UTC on the wire and East Africa Time on screen.
- Server logs carry a correlation ID and never contain credentials, tokens, contact details or amounts.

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
