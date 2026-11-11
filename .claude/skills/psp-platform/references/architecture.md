# How a screen is built in this repo

Lookup material. Match the code around you before any rule here; the spec's implementation rules win
on conflict. Reference code to copy: `src/features/providers/` (api, actions, model, components,
tests) and `src/features/admin/users/`.

## Contents

- Layout · Request flow · Feature module anatomy · Lists · Writes · Permissions and navigation ·
  The mock BFF · Logging and errors · Naming and style

## Layout

```
src/
├── app/(auth)/login/            sign-in (password → TOTP), change password
├── app/(portal)/<area>/…        thin pages: session + permission check, server read, render a feature
├── features/<module>/           api.ts · schemas.ts · model.ts · actions.ts · components/ · *.test.ts(x)
├── components/ui/               primitives: button, dialog, action-dialog, modal-form, form-field,
│                                status-badge, metric-card, record-drawer, record-section, alert-banner…
├── components/data-table/       data-table, table-card, list-toolbar, pagination, row-actions, use-paged-list
├── components/portal/           shell, header, sidebar, navigation.ts, workspaces.ts, page-heading
├── lib/api/                     client, transports, transport.ts (route list), contracts, action-result, list
├── lib/auth/                    session, tokens, grants (hasPermission), session-server (requireSession)
├── lib/mock-api/                in-process fake BFF: seed, store, routes/, resources/
└── proxy.ts                     session check and token refresh before every request
```

PSP modules, one folder each under `features/`: `merchants` (ONB-01…10), `collections` (COL-01…08),
`payouts` (PAY-01…11), `finance` (FIN-01…08), plus shared `search` (X-03), `audit` (X-05) and `staff`
(admin). Split a big module into subfolders by screen (`merchants/profile/`, `payouts/approvals/`), not
by layer.

## Request flow

1. **Read:** `app/(portal)/…/page.tsx` → `requireSession()` → permission check → `<module>Api.x()`
   (`withSessionApi(createXApi)`) → `ApiClient` → transport (mock / live / hybrid) → BFF.
2. **Write:** client component → Server Action in `actions.ts` → `requireSession()` → permission →
   Zod parse → `api.ts` → BFF → `revalidatePath` → `ActionResult` back to the component.
3. Every BFF route the portal calls is listed in `API_ROUTE_TEMPLATES` (`lib/api/transport.ts`).
   A request must name its `routeTemplate`; the logger and the mock reject anything unlisted.

## Feature module anatomy

| File | Holds | Rules |
|---|---|---|
| `schemas.ts` | Zod schemas for BFF responses and form input | Every response is parsed. Money: `z.string().regex(/^-?\d+$/)` or `z.number().int()` per the contract, never `z.number()` alone. Masked fields are plain strings and stay masked. Unknown enum values parse (as strings) and fall back to a neutral label, so a new service status never crashes a screen |
| `model.ts` | View models and label/tone maps shared by server and client | No server imports. Status → `{label, tone}` maps live here, one per vocabulary |
| `api.ts` | `createXApi(client, token)` factory + a `xApi` object bound via `withSessionApi` | Maps BFF rows to view models once. No permission logic, no UI strings beyond fallbacks |
| `actions.ts` | `"use server"` actions | `requireSession` → permission → parse (`invalidInput`) → api → `apiActionResult` (maps the BFF's field errors) → `revalidatePath`. Catch transport errors into a 500 result. Never trust ids from the client that the session should supply (the maker, `created_by`) |
| `components/` | Screens | Client components only where interaction needs it; pass `can={{…}}` flags computed on the server; never import `server-only` code |

## Lists (X-06)

- Server-paged, server-filtered, **newest first by default**; filters for status, merchant, currency
  and date range where the record has them. Use `listParams` (`lib/api/list.ts`) and
  `usePagedList` (`components/data-table/use-paged-list.ts`); page 1 renders on the server.
- Never load "all pages" (`collectPages`) for a transactional list (payments, payouts, entries,
  webhooks, audit). It's only for small reference sets (providers, banks, fee plans).
- Filters map to indexed columns the spec names (`ix_payment_request_status`, `ix_payout_merchant`).
  A new filter the BFF doesn't support is a contract change, not a client-side filter.
- Date filters: EAT day boundaries converted to UTC instants before sending.
- Detail pages show `status`, `status_description`, timestamps and a History tab link.

## Writes

- One idempotency key per submission: generate it when the dialog opens (`crypto.randomUUID()`), send
  it with every retry of that submission, regenerate only after success or when the form changes.
- Send the version the edit was based on (`updated_at`, or `version` for ledger accounts). On the BFF's
  stale-edit refusal, show "Changed by someone else" with the fresh values; never auto-retry.
- Reason fields are required wherever the spec says "with a reason" (reject, suspend, write off,
  freeze, reverse) and trimmed; empty after trim → 422 on the field.
- Map the BFF's error code into the message: `"<plain words> (<code>)"`.
- After a cross-service action, render the pending state the BFF returns; don't optimistically show
  the end state.

## Permissions and navigation

- Codes are `psp.<area>.<action>` (spec, *Users, roles and permissions*). Check with
  `hasPermission(session.grants, "psp.payout.approve")`; PSP grants have no pillar (`pillarId: null`).
- Page: `if (!hasPermission(...)) notFound();`. Action: return `actionResult(403, "You cannot …")`
  before any API call. Component: receives `can` booleans; never derives them from roles.
- **Workspaces** replace pillars: Onboarding, Collections, Payouts, Finance, Administration
  (`components/portal/navigation.ts`, `workspaces.ts`). A menu item shows when the user holds any of
  its `permissions` (X-02); read-only teams see the same item with actions hidden.
- Roles are platform-defined; the portal never offers "create role".

## The mock BFF

- `PORTAL_API_MODE=mock` answers every request in-process (`lib/mock-api/handlers.ts`). It must
  behave like the contract: envelope, paging, 401/403/404/409/422 codes, the four-eyes, KYB and
  suspense refusals, idempotency (same key → same result), stale-edit refusal, masking.
- Seed (`lib/mock-api/seed.ts`) uses invented merchants and people only, with numbers already masked.
  It carries at least one demo account per PSP role and a pair of users for maker-checker checks.
- A screen that works only in mock mode isn't done: the mock follows the contract, not the screen.

## Logging and errors

- Server logs go through `lib/api/logger.ts` (route template, correlation id, status, duration;
  sensitive keys redacted). Extend its `sensitiveKey` pattern for new PSP fields (`msisdn`,
  `account_number`, `destination`, `secret`, `iban`) rather than logging around it.
- Never `console.log` request bodies, query strings with phones, or full responses.
- Pages that fail to load render an `AlertBanner` with a retry hint, not a blank screen or a stack.

## Naming and style

- Files kebab-case, components PascalCase, actions `verbNounAction`, APIs `createXApi`.
- Labels in sentence case; status codes through `titleCase` only as a fallback to the model's map.
- No dead code, no duplicate helpers: search `components/ui` and `lib/` before writing a new one.
- Comments explain behaviour and safeguards, not history.
