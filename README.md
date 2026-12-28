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

The portal has no built-in backend: every call goes to a real, running service. Set `IDENTITY_API_BASE_URL`, `PORTAL_API_BASE_URL` and `COLLECTION_SERVICE_BASE_URL` (see [Configuration](#configuration)) to the services you have running locally before `yarn dev`; sign-in and every other page need a real backend to answer. Five wrong passwords lock an account for 15 minutes.

## Configuration

All variables are read on the server at request time, so the same build or Docker image works in every environment.

| Variable                  | Default  | Purpose                                                                                                                                                                                                                                                                                                                  |
| ------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `IDENTITY_API_BASE_URL`   | none     | When set, the Next.js server sends authentication, staff, role catalogue, and merchant identity routes directly to identity-service. Include `/api/v1` in the URL. Identity login uses username and password; initial credentials require an immediate password change. Role definitions are read-only in the dashboard. |
| `IDENTITY_API_TIMEOUT_MS` | `10000`  | Per-request timeout for identity-service.                                                                                                                                                                                                                                                                                |
| `IDENTITY_TEST_DOCUMENTS` | none     | Set to `true` to let a production build record KYB documents as test references (no file bytes) while no document storage is connected. Always allowed in development.                                                                                                                                                   |
| `IDENTITY_TEST_LOGINS`    | none     | Set to `true` to list identity's seeded test accounts and their shared password under the sign-in form in a production build. Always on in development. Never set it where the seed isn't loaded or where real accounts exist.                                                                                           |
| `COOKIE_SECURE`           | none     | Session cookies are `Secure` in production builds. Set to `false` only for a test server reached over plain http, where browsers drop Secure cookies and every sign-in returns to the login page. Never on https deployments.                                                                                            |
| `PORTAL_API_BASE_URL`     | none     | The BFF's base URL. Required.                                                                                                                                                                                                                                                                                            |
| `PORTAL_API_TIMEOUT_MS`   | `10000`  | Per-request timeout for the BFF.                                                                                                                                                                                                                                                                                         |
| `PORTAL_API_UTC_OFFSET`   | `+03:00` | Time zone used to read the auth API's token expiry times, which carry no offset (`2026-09-26 17:37:27`). Timestamps with an offset ignore it.                                                                                                                                                                            |

**Identity mode.** With `IDENTITY_API_BASE_URL` set, the routes identity-service owns go to it directly (the list is `src/lib/api/identity-routes.ts`): sign-in, change password, staff, the role catalogue, merchants (profile, people, documents, KYB, users, API keys) and reference delivery. Everything else goes to the BFF at `PORTAL_API_BASE_URL`. In this mode:

- Sign-in is username and password then a 6-digit code (identity's `/auth/otp/verify`; its local profile fixes the code at `123456` until the message provider is live). A new or reset account signs in with the initial password identity emails, then must choose its own; until it does, identity grants nothing and every page sends it back to the change step.
- Identity sends a merchant to Collection, Payout and Finance itself when it is captured, edited or approved; the portal triggers nothing. A merchant's Collection and Payout setup stays in those services' own sections.
- Administration → Reference data delivers identity's countries and currencies to Collection, Payout and Finance (needs identity's `REFERENCE_SYNC`).
- KYB documents are recorded as test references (type and size, a placeholder URL, no file bytes) until document storage is connected; preview is off. Allowed in development, or with `IDENTITY_TEST_DOCUMENTS=true`.
- The audit log and History tabs read identity's `/audit-logs` and need `backoffice.audit.view` (identity's User administrator role holds it). Without it, both stay hidden.
- Identity doesn't version merchant edits, document reviews, KYB decisions or API key writes, and refuses unknown fields. The portal leaves `updated_at` out of those requests (`UNVERSIONED_WRITES` in `src/lib/api/identity-transport.ts`); merchant user and back office user writes still send it.
- Phone numbers are sent as digits with their country code and no "+" (`254712345678`), whatever the user types (`0712 345 678`, `+256 …`).
- identity-service doesn't honour `Idempotency-Key` yet; the portal sends it, and disables buttons while a write runs.

For local development, run identity-service and set `IDENTITY_API_BASE_URL=http://127.0.0.1:8080/api/v1` in `.env.local`. The connection is server-side: the browser never sees the identity URL or tokens.

### Collections: live from collection-service

The Collections workspace reads collection-service directly, not through the BFF:

| Page                              | collection-service route                                              |
| --------------------------------- | --------------------------------------------------------------------- |
| Payment requests and its records  | `GET /charge`, `GET /charge/{publicId}`                               |
| Received payments and its records | `GET /payments/c2b`, `GET /payments/c2b/{publicId}`                   |
| Fee plans (read-only)             | `GET /config/fee-plans`, `/{id}`, `/{id}/tiers`, `/config/currencies` |

Screens the service has no route for yet (the dashboard, STK pushes, reference lookup, provider callbacks, suspense, providers and paybills, merchant webhooks) are hidden: their URLs return Page not found. The routing is in `src/lib/api/collection-service-transport.ts`; the feature is in `src/features/collections/service/`.

| Variable                               | Default         | Purpose                                                                       |
| -------------------------------------- | --------------- | ----------------------------------------------------------------------------- |
| `COLLECTION_SERVICE_BASE_URL`          | none            | The service with its context path, e.g. `http://localhost:8080/api/v1`        |
| `COLLECTION_SERVICE_TIMEOUT_MS`        | `10000`         | Per-request timeout                                                           |
| `COLLECTION_SERVICE_USER_ID`           | `1`             | Sent as `X-User-Id`                                                           |
| `COLLECTION_SERVICE_ROLES`             | `ROLE_MERCHANT` | Sent as `X-User-Roles`                                                        |
| `COLLECTION_SERVICE_ORGANISATION_ID`   | `1`             | Sent in `X-User-Grants`; the service returns only this organisation's records |
| `COLLECTION_SERVICE_DASHBOARD_API_KEY` | none            | Sent as `X-Dashboard-Api-Key` on `/config/**` (fee plans, currencies)         |

The service trusts these headers from its gateway; until the BFF fronts it, the portal sends them from the settings above. Real authentication replaces them in that one transport. With the service down or the base URL unset, each panel shows the error and the rest of the portal is unaffected.

### Finance: live from finance-service

The Finance workspace reads stride-finance-service (the ledger) directly, not through the BFF. Every page reads `GET /reports/**` with the dashboard key; the writes are refund proposals and decisions (`/ops/refunds/**`) and adjustment proposals, decisions and reversals (`/ops/adjustments/**`, `/ops/entries/{id}/reversal`), sent with the ops token and the signed-in user as `X-User-Id`.

| Page                       | finance-service route                                       |
| -------------------------- | ----------------------------------------------------------- |
| Overview (dashboard)       | `GET /reports/dashboard?from=&to=`                          |
| Ledger controls            | `GET /reports/controls`                                     |
| Header ledger light        | `GET /reports/health` (staff only, reused for 60 s)         |
| Merchant balances          | `GET /reports/merchant-balances`                            |
| Ledger accounts, statement | `GET /reports/accounts`, `/reports/accounts/{id}/statement` |
| Journal entries, entry     | `GET /reports/entries`, `/reports/entries/{journalEntryId}` |
| Reconciliation             | `GET /reports/reconcile-findings`, with `/reports/float`    |
| Float                      | `GET /reports/float`                                        |
| Revenue and costs          | `GET /reports/revenue?from=&to=`                            |
| Holds                      | `GET /reports/holds`                                        |
| Adjustments and reversals  | `GET /ops/adjustments`, `/ops/adjustments/{id}`             |

Periods are East Africa days sent as UTC instants (`from` included, `to` excluded, at most 366 days); pages count from 0 on the wire and hold 1–100 rows. The client is `src/lib/api/finance-service.ts`; the feature is in `src/features/finance/service/`.

| Variable                            | Default | Purpose                                                                          |
| ----------------------------------- | ------- | -------------------------------------------------------------------------------- |
| `FINANCE_SERVICE_BASE_URL`          | none    | The service with its context path, e.g. `http://localhost:8082/api/v1`           |
| `FINANCE_SERVICE_TIMEOUT_MS`        | `10000` | Per-request timeout (the header light uses 3 s)                                  |
| `FINANCE_SERVICE_DASHBOARD_API_KEY` | none    | Sent as `X-Dashboard-Api-Key` on `/reports/**`; without it nothing is called     |
| `FINANCE_SERVICE_OPS_TOKEN`         | none    | Sent as `X-Finance-Ops-Token` on `/ops/refunds/**`; without it no refund is sent |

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
│   ├── api/                 Transport interface, the live transport, client, logger
│   ├── auth/                Sessions, tokens, the permission catalogue and grant checks
│   └── money.ts, time.ts    Whole-unit money and East Africa Time rules
├── types/                   API envelope types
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
- Responses are validated with Zod. Feature modules (`src/features/*/api.ts`) are the only callers of the transport.

### Authentication

1. `POST /auth/login` checks the password and opens a verification challenge. It never returns tokens. Only active staff accounts sign in, and a blocked back office channel is refused.
2. `POST /auth/otp/verify` checks the 6-digit code and returns an access and refresh token pair.
3. `GET /auth/me` returns the user, their roles and their effective grants.

Tokens are stored in HTTP-only cookies. `src/proxy.ts` redirects requests without a session to `/login` and refreshes the short-lived access token shortly before it expires. Every portal layout and Server Action re-checks the session through `/auth/me`.

### Permissions and workspaces

- Permission codes follow `backoffice.<area>.<action>` and come from platform roles (`src/lib/auth/catalog.ts`, from the spec's role table). The portal never creates roles.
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

To call a merchant's own payout or payment-request push directly with `curl`, outside the browser (for manual testing or scripting), see [`docs/testing-merchant-writes-with-curl.md`](docs/testing-merchant-writes-with-curl.md).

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
