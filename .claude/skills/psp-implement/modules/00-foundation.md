# Module brief 00: foundation (turn the MERL portal into the PSP portal)

Everything every PSP screen stands on. Sources: the spec's *Platform context*, *Users, roles and
permissions*, X-01…X-07 and *Implementation rules*; `docs/project-structure.md`; the current
`lib/api`, `lib/auth`, `lib/mock-api`, `components/*`.

Do this first. Feature briefs 01–04 assume it. Each numbered part is its own PR (or at least its own
commit series), in this order.

## Goal

A signed-in staff member lands in their team's workspace, sees only what their `psp.*` permissions
allow, and every later screen can reuse: the PSP contract conventions, money/time/identifier display,
status, timelines, JSON viewer, confirmation dialogs, global search, History tab, and a mock BFF with
PSP data.

## Parts

1. **Contract skeleton** — `docs/psp-api-contract.md`: transport and envelope (keep
   `{resultCode, success, message, data}`, `errorCode`, `errors`), paging (`page`, `pageSize`,
   `totalItems`, `totalPages`, sort `field:asc|desc`, default newest first), list filters (status,
   merchant, currency, `from`/`to` as UTC instants), money (decimal strings of whole units, with
   `currency`), timestamps ISO-8601 UTC, `Idempotency-Key` header on every write, version field on
   every edit and the stale-edit error, the 401/403/404/409/422 mapping and service error codes passed
   through (`ck_appr_four_eyes` …), masking guarantees, auth routes (X-01). Mark the old
   `docs/api-contract.md` as MERL legacy at its top.
2. **Auth (X-01)** — **keep the current login** (password, then a one-time code sent by SMS/email,
   refresh, `/auth/me`, password reset; decided 2026-11-11 instead of the spec's TOTP). Add only the
   PSP refusals: staff accounts only, the `BACK_OFFICE` channel block, forced password change
   (`password_change_required`). Rebrand the copy.
3. **Permissions and workspaces (X-02)** — grants are `psp.*` codes with `pillarId: null`; replace
   the pillar picker with a **workspace picker** (Onboarding, Collections, Payouts, Finance,
   Administration): one workspace → straight in; several → picker. `navigation.ts` menus per
   workspace from the domain map; Auditor sees every menu read-only. Page and action checks via
   `hasPermission`.
4. **Display primitives** — in `lib/format.ts`: `formatMoney(amount, currency)` (string/bigint in,
   `KES 12,500` out), `formatDateTime` (EAT with zone), `eatDayToUtcRange`. In `components/ui`:
   `Money`, `MoneyInput` (whole numbers only), `MaskedValue`, `Identifier` (mono, copy, middle
   truncation), `StatusBadge` on tokens, `Timeline` (X-07), `JsonViewer`, `ConfirmActionDialog`
   (restates the effect, required reason, idempotency key per open), `HistoryTab` (X-05 rows), `SlaBadge`.
   Each with tests.
5. **Tokens and brand** — neutral `--psp-*` tokens replacing `creaw-*`/`pillar-*`, workspace
   accents, AA contrast enforced in `design-tokens.test.ts`; product name and logo from the user.
6. **Mock BFF** — new seed: invented merchants across every onboarding stage, paybills, services,
   requests, received payments, suspense cases, webhooks, payouts in every status, batches,
   approvals, screening hits, beneficiaries, funding accounts, ledger accounts, entries, holds; all
   numbers pre-masked. Demo staff: one per spec role, plus a second payout approver and a second
   onboarding approver for maker-checker. Contract refusals implemented once in the mock core.
7. **Global search (X-03)** — header search box, input detection (merchant / reference with Damm
   check / receipt / phone in a POST body / public id / ledger entry id), grouped results.
8. **Audit viewer and staff admin** — `/audit` with filters (user, merchant, action, entity, date;
   `psp.audit.view`); staff accounts, role assignment from the platform roles, channel blocks
   (`psp.staff.manage`). Reuse the existing admin user screens' structure.
9. **Remove MERL** — pillars, participants, VAWG, WEE, grants, donors, projects, assessments,
   reporting, field submissions, MERL mock routes and seed, MERL docs. Done **together with parts 3
   and 6** (decided 2026-11-11): the PSP mock replaces the MERL store, so the switch and the removal
   land as one commit series that builds at each step.

Order used: 1 → 5 → 4 → (6 + 3 + 9) → 7 → 8. Brand: "Onwards" + "PSP Back Office", colours from
`docs/loho.png`.

## Status (2026-11-11)

Built on `feature/00-foundation`, in this order:

| Part | Commit | Notes |
|---|---|---|
| Spec, schemas, skills | `45a8ca1` | |
| 1 Contract | `501f7ad` | `docs/psp-api-contract.md`; MERL contract later deleted |
| 5 Brand and tokens | `4613c9b` | `--psp-*` tokens from `docs/loho.png`, AA-checked; logo `public/onwards-logo.png`; cookies `psp_*` |
| 4 Display primitives | `f5d7a07` | `lib/money.ts`, `lib/time.ts`, `lib/status.ts`, `lib/idempotency.ts`; `Money`, `MoneyInput`, `MaskedValue`, `Identifier`, `SlaBadge`, `Timeline`, `JsonViewer`, `ConfirmActionDialog`; writes always send `Idempotency-Key` |
| 3 + 6 + 9 Switch | `5b0eb8b` | PSP mock BFF (`lib/mock-api`), `lib/auth/catalog.ts`, workspaces and picker, MERL removed |
| 7 Search | `48fb029` | Header search via a Server Action (no query in URLs); `lib/damm.ts`; `features/search` |
| 8 Staff and audit | `811ab7d` | `/admin/staff`, `/audit`, `features/audit/components/history-tab.tsx` (HistoryTab lives with the audit feature, not `components/ui`) |
| 2 Forced password change | (next commit) | `requireSession` sends flagged users to `/login?change=required` |

Decided in the run: login keeps password + SMS/email OTP; tests cover business logic only; the
feature catalogue (`WORKSPACE_FEATURES`) lists each workspace's spec features and a brief sets
`href` and adds its menu item when it ships a page; search results get links through
`RESULT_PAGES` in `features/search/model.ts`.

Still open: Docker image and CI names still say `creaw-admin-dashboard`; workspace menus hold
only built pages; the auditor's read access to queues (contract → Open questions 7).

## Proposed page routes (confirm in part 3)

| Workspace | Routes |
|---|---|
| Shared | `/merchants/[id]` (ONB-02 profile, tabs by `?tab=`), `/search`, `/audit` |
| Onboarding | `/onboarding` (board/table, ONB-01), `/onboarding/merchants/new` (ONB-03) |
| Collections | `/collections` (COL-08), `/collections/requests[/id]`, `/collections/payments[/id]`, `/collections/references`, `/collections/messages`, `/collections/suspense[/id]`, `/collections/webhooks`, `/collections/providers`, `/collections/fee-plans[/id]` |
| Payouts | `/payouts` (PAY-11), `/payouts/list`, `/payouts/[publicId]`, `/payouts/batches[/id]`, `/payouts/approvals`, `/payouts/attention`, `/payouts/screening`, `/payouts/beneficiaries`, `/payouts/float`, `/payouts/routes`, `/payouts/fee-plans`, `/payouts/webhooks` |
| Finance | `/finance` (FIN-03 + summary), `/finance/balances`, `/finance/accounts/[id]` (statement), `/finance/entries/[id]`, `/finance/reconciliation`, `/finance/holds`, `/finance/adjustments/new`, `/finance/float`, `/finance/revenue` |
| Administration | `/admin/staff`, `/admin/staff/[id]` |

## Decided design

| Concern | Design |
|---|---|
| BFF | Separate service; this repo calls only it, through `lib/api`. Mock and hybrid modes stay |
| Grants | `{ permissionCode: "psp.x.y", pillarId: null }`; no scoping; `hasPermission` unchanged |
| Money in the browser | Decimal strings; never `number` arithmetic on amounts. Totals come from the BFF |
| Idempotency | Generated per dialog open, sent as `Idempotency-Key`; regenerated after success |
| Versions | Edits send `updatedAt` (or `version` for ledger accounts); stale → 409 with the fresh record |
| Time | UTC on the wire; EAT on screen with "EAT"; filters converted in `lib/format.ts` |

## Done when

- Every demo role signs in with password + TOTP and lands in the right workspace with the right menu;
  a page outside their permissions shows "Page not found"; actions return 403 without the code.
- The display primitives and their tests exist and the design-token test passes on the new tokens.
- The mock BFF serves the contract conventions (paging, refusals, idempotency, stale edits).
- Global search, audit viewer and staff admin work in mock mode.
- No MERL route, menu, seed or doc remains (part 9), and `yarn lint && yarn typecheck && yarn test:run
  && yarn build` is green.

## Raise these; don't decide them alone

- product name, logo and brand colour;
- whether the BFF exposes a password reset, and TOTP enrolment for new staff;
- the session inactivity timeout (rule 16) and where it's configured;
- the suspense SLA and stale-balance interval (from collection/payout configuration via the BFF);
- the final page routes.
