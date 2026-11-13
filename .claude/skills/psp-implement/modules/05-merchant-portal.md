# Module brief 05: merchant portal (MER-00 … MER-17)

Merchants' own users in the same app: their dashboard, collections, payouts, approvals,
beneficiaries, statements, webhooks, API keys and team. Sources: spec → *Merchant portal features*
(a draft: read its *Open points* first); contract → *Merchant portal (draft)*; `docs/sql/payout_schema.sql`
(`origin_system = 'MERCHANT_PORTAL'`, `*_principal_type = 'ORGANISATION_USER'`); `identity.sql`
(`organisation_user`, `role_assignment`).

**Prerequisites:** brief 00. The staff features each merchant screen mirrors (COL-01, PAY-01/02/03/06,
FIN-02, COL-05/PAY-10, ONB-09/10) should exist first so their components, schemas and mock data are
reused, not rebuilt.

## The one rule above all

**Organisation scope comes from the session, never from the browser.** Every `/merchant/*` request
is scoped by the BFF to the session's active organisation; the portal never sends an organisation
id in a query or body. Another organisation's record is 404. A screen, action or mock route that
takes an organisation id from client input is a CRITICAL review finding.

## Build order

1. **MER-00 sign-in and context** — `/auth/me` gains `account_type`, `organisations`,
   `active_organisation_id`; landing routes by account type (staff → `/workspaces`, merchant user →
   `/merchant` or the organisation picker at `/merchant/select`); `POST /auth/organisation` switches;
   the shell shows the active merchant and a switcher; merchant grants are `merchant.*` codes. Mock:
   let `ORGANISATION_USER` accounts with ACTIVE `organisation_user` links sign in on
   `MERCHANT_PORTAL`, seed links and merchant roles per organisation.
2. **MER-01 dashboard** — the merchant's balances, money in, payouts by status, approvals waiting,
   failed webhooks; every figure links to its list.
3. **MER-02 collections**, **MER-03 payouts** (list, detail without provider internals, create with
   the service's preview), **MER-05 approvals** (four-eyes, comment on reject, maker read-only).
4. **MER-04 bulk files**, **MER-06 beneficiaries**, **MER-07 statements** (CSV and PDF, both from
   the BFF).
5. **MER-08 webhooks** (admins change URLs themselves), **MER-09 API keys** (admins create sandbox
   keys themselves; secret once), **MER-10 team** (at least one active merchant admin remains),
   **MER-11 suspense that may be ours** (view and flag only; never allocate).

**First slice (decided 2026-11-13):** MER-00, MER-01 and MER-02, with the merchant's STK pushes and
CSV export (MER-15). Proposed later: MER-12 settlements, MER-13 fees/limits/profile, MER-14 request a
payment, MER-16 activity log, MER-17 refunds. Their open points are in the spec's *Decisions and open
points for the merchant portal*: resolve them before building those features.

## Decided design

| Concern | Design |
|---|---|
| App | Same Next.js app and sign-in; a separate area `app/(merchant)/merchant/...` with its own layout, menu and workspace identity. Staff code is never loaded for merchant routes |
| Landing | `landingPath` takes the account type: staff as today; merchant user → `/merchant` (one organisation) or `/merchant/select` |
| Permissions | `merchant.*` codes in `lib/auth/catalog.ts`; staff pages require staff codes, so a merchant can never open one (and the reverse) |
| Copy | Merchant screens speak to the merchant ("Your payouts"), never to PSP teams; the product line on merchant pages is "Onwards for merchants" |
| Shared components | Reuse money, masking, timelines, confirm dialogs, tables; provider internals (routes, funding accounts, raw provider payloads) are never shown to merchants |

## Done when

Every MER rule has a business-logic test, especially organisation scoping (another merchant's id →
404, no organisation id accepted from the browser), maker-checker for merchant checkers, and the
staff/merchant separation in both directions; each merchant role is checked in the browser
(`psp-verify`); the gate is green.

## Decided (2026-11-11)

Admins self-serve webhook URLs and sandbox keys; users of merchants not yet live can't sign in
(`MERCHANT_NOT_LIVE`); statements in CSV and PDF; merchants see and flag suspense that may be theirs.
Roles `MERCHANT_VIEWER`, `MERCHANT_MAKER`, `MERCHANT_CHECKER`, `MERCHANT_ADMIN` with the `merchant.*`
codes in the spec (admin manages access but can't move money); product name "Onwards for merchants".

## Raise these; don't decide them alone

Anything new in the spec's *Decisions and open points for the merchant portal*; whether merchant users get MFA beyond the one-time code; session length for merchant users.
