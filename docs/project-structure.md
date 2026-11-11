# Project structure

The Onwards PSP back office is built with Next.js 16 (App Router), React, Tailwind 4 and Vitest. Tests (`*.test.ts(x)`) sit next to the code they cover and test business rules only.

```
├── src/
│   ├── app/                  Routes only: pages and layouts, kept thin
│   │   ├── (auth)/login/     Sign-in, one-time code and password reset
│   │   ├── (portal)/         Signed-in screens, wrapped in the portal shell
│   │   │   ├── workspaces/   The workspace picker
│   │   │   ├── onboarding/, collections/, payouts/, finance/
│   │   │   │                 Each team's workspace; feature pages sit under them
│   │   │   └── admin/        Administration (staff accounts; the audit log is /audit)
│   │   ├── layout.tsx        Root HTML, fonts and theme
│   │   └── globals.css       Design tokens (the Onwards palette, status tones, workspace accents)
│   ├── features/<module>/    Code for each business module (merchants, collections, payouts, …)
│   │   ├── api.ts            Typed calls to the BFF for this module
│   │   ├── schemas.ts        Zod schemas for requests and responses
│   │   ├── model.ts          View models and status label/tone maps
│   │   ├── actions.ts        Server Actions: check session and permission, validate, call api
│   │   └── components/       The module's screens
│   ├── components/
│   │   ├── ui/               Generic UI: money, masked values, identifiers, timelines, dialogs
│   │   ├── data-table/       Tables: sorting, paging, filters, row actions
│   │   ├── portal/           Shell: header, sidebar, workspaces, navigation, user menu
│   │   └── features/auth/    Login form
│   ├── lib/
│   │   ├── api/              HTTP layer: client, live, mock and hybrid transports
│   │   ├── auth/             Session, tokens, the permission catalogue and grant checks
│   │   ├── mock-api/         The mock BFF: seed data, store, route handlers
│   │   └── money.ts, time.ts, status.ts, idempotency.ts, format.ts
│   ├── types/                Shared types: API envelope (api.ts), mock tables (db.ts)
│   ├── proxy.ts              Runs before every request: refreshes the session and guards routes
│   └── test/                 Test setup and tests that span the whole project
├── docs/
│   ├── PSP Back-Office Portal — Feature Specification.md
│   ├── psp-api-contract.md   The BFF contract the portal codes against
│   └── sql/                  identity, psp_collection, psp_payout and psp_ledger schemas
├── docker/                   Dockerfile, docker-compose and an example environment file
├── public/                   Static assets (the Onwards logo)
└── .github/workflows/ci.yml  CI: lint, typecheck, tests, build
```

## Where data comes from

Set `PORTAL_API_MODE` in `.env.local`:

| Mode     | Behaviour                                                                            |
| -------- | ------------------------------------------------------------------------------------ |
| `mock`   | Every request goes to `src/lib/mock-api` (no backend needed)                         |
| `live`   | Every request goes to `PORTAL_API_BASE_URL`                                          |
| `hybrid` | Routes listed in `PORTAL_API_LIVE_ROUTES` go live, and everything else uses the mock |

Requests flow through these files:

1. `features/*/actions.ts` (Server Action)
2. `features/*/api.ts`
3. `lib/api/client.ts`
4. A transport, picked by `lib/api/portal-client.ts`

## API calls

All backend calls happen on the server. The browser never calls the API directly; it calls Server Actions, or gets data from pages that render on the server.

| Where                         | What it does                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------- |
| `features/<module>/api.ts`    | The module's endpoints, as typed functions (`createXApi(client, token)`)                              |
| `features/<module>/schemas.ts`| Zod schemas that check every response, and form input                                                 |
| `features/<module>/actions.ts`| Server Actions the screens call: check session and permission, validate input, call `api.ts`          |
| `lib/api/session-api.ts`      | `withSessionApi`: binds a feature API to the signed-in user's token                                   |
| `lib/api/client.ts`           | `ApiClient`: adds a correlation id to each request and hands it to the transport                      |
| `lib/api/transport.ts`        | The list of every allowed route (`API_ROUTE_TEMPLATES`) and the transport interface                   |
| `lib/api/live-transport.ts`   | Real HTTP: `fetch`, Bearer token, timeout, error types                                                |
| `lib/api/mock-transport.ts`   | Hands requests to the fake backend in `lib/mock-api`                                                  |
| `lib/api/hybrid-transport.ts` | Sends some routes live and the rest to the mock, and bridges the session between them                 |
| `lib/api/portal-client.ts`    | Picks the transport from `PORTAL_API_MODE`                                                            |
| `lib/api/contracts.ts`        | Shared response shapes: the envelope `{resultCode, success, message, data}`, and paged lists          |
| `lib/api/action-result.ts`    | The result shape every Server Action returns to the browser                                           |
| `lib/api/list.ts`, `pagination.ts`, `sorted-page.ts` | Paging, filtering and sorting helpers for list screens                         |
| `lib/api/logger.ts`           | Logs each API call                                                                                    |
| `lib/auth/`                   | Login, logout, refreshing tokens and the session cookie (the `/auth/*` calls)                         |

Pages (`app/**/page.tsx`) read data on the server through the feature's `api.ts`. Writes always go through `actions.ts`.

## Common tasks

| To…                         | Go to                                                              |
| --------------------------- | ------------------------------------------------------------------ |
| Add a page                  | `src/app/(portal)/<route>/page.tsx`, then render a feature screen  |
| Change a module's screen    | `src/features/<module>/components.tsx` (or its subfolders)         |
| Connect a new BFF route     | `docs/psp-api-contract.md`, `lib/api/transport.ts`, the feature's `api.ts` |
| Add sample data             | `src/lib/mock-api/seed.ts`, then its route in `routes/`            |
| Change colours              | `src/app/globals.css`                                              |
| Change a workspace menu     | `src/components/portal/navigation.ts` (and `workspaces.ts` for its features) |

## Scripts

Run these with `yarn`:

| Script         | Does                     |
| -------------- | ------------------------ |
| `dev`          | Start the dev server     |
| `test:run`     | Run the tests once       |
| `typecheck`    | Type-check the project   |
| `lint`         | Run ESLint               |
| `format`       | Format with Prettier     |
| `build`        | Build for production     |
