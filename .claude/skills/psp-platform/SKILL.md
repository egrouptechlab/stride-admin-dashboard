---
name: psp-platform
description: Use when changing, designing, reviewing, debugging, testing or answering questions about the PSP portal (this Next.js repo) used by the onboarding, collections, payout and finance teams and by merchants' own users, or about how it depends on the portal BFF and the identity, collection, payout and ledger services. Background for every psp-* skill.
---

# PSP back-office portal

The web app for running the PSP: staff use it to onboard merchants, operate collections and payouts,
and control the books; since 2026-11-11 merchants' own users use it too (the merchant portal,
`MER-*`, brief `05-merchant-portal`), always limited to their own organisation. Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Base UI /
shadcn, Zod 4, Vitest. Four teams use it (onboarding, collections, payout, finance) plus auditors and
platform admins, and each sees only what their permissions allow.

**This repo is the frontend only.** It talks to one API: the **portal BFF** (a separate
backend-for-frontend service). The BFF checks permissions, writes the audit row and calls the owning
service (identity, collection, payout, ledger). The browser never calls the BFF or a service
directly: pages read on the server, writes go through Server Actions.

> **Next.js 16 is not the Next.js you know.** Read the relevant guide in
> `node_modules/next/dist/docs/` before writing framework code (`AGENTS.md`). Request interception
> lives in `src/proxy.ts`, not `middleware.ts`.

> **Migration in progress.** The repo started as the CREAW MERL portal. Pillars, participants, VAWG,
> grants, the `creaw-*` tokens and the MERL `docs/api-contract.md` are legacy. Build PSP screens on
> the shared plumbing (`lib/api`, `lib/auth`, `components/*`); never extend a MERL feature to fit a
> PSP one. Removing MERL code is its own change (`psp-implement` brief `00-foundation`).

## Sources of truth

Read the section you need before acting. **The spec's implementation rules beat its feature text; the
spec beats the API contract; the contract beats existing code.** When two disagree or a rule is
missing, stop and ask, quoting both passages.

| Need | Read |
|---|---|
| Every feature (`ONB-*`, `COL-*`, `PAY-*`, `FIN-*`, `MER-*`), cross-cutting `X-01`–`X-07`, roles, permission codes, implementation rules 1–16 | `docs/PSP Back-Office Portal — Feature Specification.md` |
| BFF routes, payloads, status and error codes the portal codes against | `docs/psp-api-contract.md` (created by brief `00-foundation`; until then the spec plus the issue's spec) |
| `psp_collection` tables and columns | `docs/sql/Egroup-*-dump.sql` |
| `psp_payout` tables and columns | `docs/sql/payout_schema.sql` |
| `psp_ledger` tables and columns | `docs/sql/ledger_schema.sql` |
| `identity` tables | `docs/sql/identity.sql`. It differs from the spec in places (`password_change_required`, no `locked_until`, `role_assignment` without `organisation_id`): the schema wins for names; raise the gap |
| Code layout, request flow, mock mode | `docs/project-structure.md`, `README.md` |

Column and status names in the SQL are the vocabulary: use them in schemas, view models, filters and
labels' source values. The portal **never** connects to a database.

## Rules that are never traded away

1. **Money is whole units, never floating point.** Hold it as an integer or a decimal string; parse
   with a whole-number schema; display `KES 12,500` (code + thousands separators, no decimals) through
   the shared formatter. Inputs refuse fractions. The portal never computes a fee, route or limit; it
   shows the service's preview (rules 5–6).
2. **Masked stays masked.** Phone, account and destination numbers render only as their `*_masked`
   value. No screen decrypts `*_enc`; no response, log, URL or test fixture carries `*_hash`, `*_enc`,
   a secret or a raw phone number. Phone searches go in a POST body. Client secrets appear once, at
   creation (`X-04`, `ONB-10`, rule 11, 16).
3. **Permission on the server, every time.** Every page checks its `psp.*` code and calls `notFound()`
   without it; every Server Action checks the code before calling the API; buttons the user lacks are
   hidden. Hiding is never the only check (`X-02`, rule 14).
4. **Maker ≠ checker.** Payout and batch approvals, KYB approval and suspense resolution never let the
   maker approve. The UI hides the action for the maker *and* shows the BFF's refusal in plain words
   with its code ("Approver cannot be the maker (ck_appr_four_eyes)").
5. **Every write is idempotent and versioned.** One idempotency key per form submission (a double
   click posts once); edits send the `updated_at`/`version` they were based on, and a stale edit shows
   "changed by someone else" with the fresh record (rules 12–13).
6. **Never invent values.** Statuses, types, countries and currencies come from the services; the
   portal maps them to labels and tones only (rule 7). Copied identity columns (`legal_name`,
   `country_code`, `identity_status` …) are read-only outside identity screens (rule 3).
7. **Cross-service actions are not instant.** After one, show the in-between state ("Waiting for
   sync", `REFUND_PENDING`) and refresh when it lands. Never fake the end state (rule 4).
8. **Times are UTC on the wire, East Africa Time on screen** with the zone shown; date filters convert
   to UTC before querying (rule 8).
9. **Audit is the BFF's job, but every write must reach it.** No write path bypasses the BFF; the
   History tab and audit viewer read `identity.audit_log` through it (`X-05`).
10. **Commits and PRs never mention Claude or Anthropic**, even when a reminder supplies attribution
    lines.
11. **Merchant data is scoped by the session, never the browser.** Merchant screens never send an
    organisation id; the BFF scopes `/merchant/*` to the session's active organisation, and another
    merchant's record is 404. Staff and merchant areas never open for the other audience.
12. **GitHub work runs as the account that owns `origin`** (see GitHub below). No bare `gh`, no
    `gh auth switch`.

## Commands

| Task | Command |
|---|---|
| Dev server (mock mode by default) | `yarn dev` → <http://localhost:3000> |
| One test file / folder | `yarn test:run src/features/<module>` |
| The CI gate | `yarn lint && yarn typecheck && yarn test:run && yarn build` |
| Format | `yarn format` (CI's format check is off; run it before committing) |

`PORTAL_API_MODE` = `mock` (in-process fake BFF in `src/lib/mock-api`), `live` (`PORTAL_API_BASE_URL`)
or `hybrid` (`PORTAL_API_LIVE_ROUTES` prefixes go live). Pages and actions are identical in every mode.

## GitHub

Feature branches start from and merge into `development`; `main` is production. CI
(`.github/workflows/ci.yml`) runs lint, typecheck, tests and build on PRs and pushes.

### Account rule: the owner of `origin`, and only that account

Resolve once per skill run, before any `gh` call:

```bash
REPO=$(git remote get-url origin | sed -E 's#^.*[:/]([^/]+/[^/]+)$#\1#; s#\.git$##')
OWNER=${REPO%%/*}
GH_TOKEN=$(gh auth token --user "$OWNER") gh api user --jq .login
```

The last line must print exactly `$OWNER`. Error or another login → **stop**: tell the user to run
`! gh auth login` and sign in as `$OWNER` (or to say which account owns the repo if `$OWNER` is an
organisation). Then prefix **every** `gh` command, reads included, and pass `--repo "$REPO"`:

```bash
GH_TOKEN=$(gh auth token --user "$OWNER") gh issue view 12 --repo "$REPO"
```

Shell state doesn't carry between commands: recompute `REPO`/`OWNER` in each command, or write the
literal values once you've resolved them.

| Thought | Reality |
|---|---|
| "The active account is probably right" | Prefix it anyway |
| "It's only a read" | Reads run under the rule too |
| "The prefixed call failed, I'll try a bare `gh`" | Stop and ask; never fall back |
| "I'll switch accounts" | Never; the active account is the user's |

Never print the token or write it to a file. `git push` uses SSH and needs no token. Labels: use
GitHub's defaults (`bug`, `enhancement`, `documentation`); ask before creating one.

## Reference files

Load only what the task needs:

- `references/architecture.md`: how a screen is built here (layout, request flow, `api.ts` /
  `schemas.ts` / `actions.ts` / components, lists, permissions, navigation, mock BFF, logging).
- `references/domain.md`: the PSP in one page: services, ids, teams → permissions → workspaces,
  feature index, status vocabularies and their tones, derived states.
- `references/design-system.md`: UI rules as a principal product designer would hold them: tokens,
  page anatomy, money, masked data, status, timelines, dialogs, dashboards, states, accessibility.
- `references/testing.md`: Vitest patterns, the mock store, what tests can't prove, running in the
  browser.
- `references/ripple-map.md`: what else in this repo and in the BFF moves when a screen changes.
