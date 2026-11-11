# The PSP in one page

A map, not a replacement: the spec (`docs/PSP Back-Office Portal — Feature Specification.md`) holds
every rule. Read the feature section before building it.

## Services and ids

| Service | Database | Owns (what the portal shows from it) |
|---|---|---|
| identity | `identity` | organisations (merchants), people, KYB/KYC documents and checks, user accounts, API clients, roles, audit log |
| collection | `psp_collection` | providers, shared paybills (`collection_account`), merchant services, fee plans, payment references, requests, pushes, C2B messages, received payments, suspense, webhooks |
| payout | `psp_payout` | banks, funding accounts (`payout_account`), routes, merchant payout settings, beneficiaries, fee plans, payouts, batches, approvals, screening, attempts, webhooks |
| ledger | `psp_ledger` | accounts, entries and lines, balances, holds |

- A merchant is `identity.organisation.id` = `merchant.organisation_id` (collection) =
  `merchant_id` (payout, ledger). A staff member is `identity.user_account.id`.
- No cross-database keys: the **BFF** joins across services. The portal asks the BFF for joined views.
- URLs use `public_id` (UUIDv7) where the record has one, otherwise its id (rule 9).
- `is_deleted = 1` rows never show (rule 10).

## Teams, permissions, workspaces

| Workspace | Roles | Key permissions | Features |
|---|---|---|---|
| Onboarding | `PSP_ONBOARDING_OFFICER`, `_APPROVER` | `psp.merchant.view/edit`, `psp.kyb.review`, `psp.kyb.approve`, `psp.feature.manage` | ONB-01…10 |
| Collections | `PSP_COLLECTIONS_AGENT`, `_SUPERVISOR` | `psp.collection.view`, `psp.suspense.work/resolve`, `psp.webhook.resend`, `psp.provider.manage`, `psp.fee.manage` | COL-01…08 |
| Payouts | `PSP_PAYOUT_OPERATOR`, `_APPROVER` | `psp.payout.view/upload/status_query`, `psp.beneficiary.manage`, `psp.route.manage`, `psp.payout.approve`, `psp.screening.review`, `psp.payout.enable`, `psp.payout.fee_manage` | PAY-01…11 |
| Finance | `PSP_FINANCE_ANALYST`, `_CONTROLLER` | `psp.ledger.view`, `psp.report.view`, `psp.ledger.adjust`, `psp.float.fund` | FIN-01…08 |
| Administration | `PSP_ADMIN`, `PSP_AUDITOR` | `psp.staff.manage`, `psp.audit.view` | staff, channel blocks, audit (X-05) |

| Merchant portal (`/merchant`) | `MERCHANT_VIEWER`, `MERCHANT_MAKER`, `MERCHANT_CHECKER`, `MERCHANT_ADMIN` (audience MERCHANT, per organisation) | `merchant.dashboard.view`, `merchant.collection.view`, `merchant.payout.view/create/upload/approve`, `merchant.beneficiary.manage`, `merchant.suspense.flag`, `merchant.statement.view`, `merchant.webhook.manage`, `merchant.apikey.manage`, `merchant.user.manage` | MER-00…10 |

`PSP_AUDITOR` reads every staff screen. "Read-only for other teams" in a feature means the page needs the
view code of *any* team that may read it; actions still need the acting code.

Separation of duties (UI hides + BFF refuses):
- payout/batch approver ≠ maker (`ck_appr_four_eyes`), one approval per person (`uq_approval_once`),
  rejection needs a comment;
- KYB approver ≠ `organisation.created_by`;
- suspense: agent sets `IN_REVIEW`, only a supervisor resolves.

## Feature index

| Area | IDs | Screens |
|---|---|---|
| Cross-cutting | X-01 login (password + TOTP) · X-02 permission-aware nav · X-03 global search · X-04 protected data · X-05 audit + History tabs · X-06 lists · X-07 status timelines | |
| Onboarding | ONB-01 merchant list/board · 02 profile (tabs) · 03 capture · 04 documents and checks · 05 KYB decision · 06 PSP features · 07 collection setup · 08 payout setup · 09 merchant users · 10 API keys | |
| Collections | COL-01 payments · 02 reference lookup · 03 paybill messages · 04 suspense queue · 05 webhooks · 06 providers and paybills · 07 fee plans · 08 dashboard | |
| Payouts | PAY-01 payouts · 02 bulk files · 03 approval queue · 04 needing attention · 05 screening · 06 beneficiaries · 07 float · 08 routes/funding/banks · 09 fee plans · 10 webhooks · 11 dashboard | |
| Merchant portal | MER-00 sign-in and organisation context · 01 dashboard · 02 collections · 03 payouts · 04 bulk files · 05 approvals · 06 beneficiaries · 07 statements · 08 webhooks · 09 API keys · 10 team | |
| Finance | FIN-01 balances · 02 statements and entries · 03 ledger controls · 04 reconciliation · 05 holds · 06 adjustments and reversals · 07 float funding and sweeps · 08 revenue and costs | |

## Status vocabularies → tone

Tones are `components/ui/status-badge.tsx`'s `neutral | info | warning | success | danger`. Keep one
map per vocabulary in the module's `model.ts`; an unknown value renders `neutral` with `titleCase`.

| Vocabulary | success | info | warning | danger | neutral |
|---|---|---|---|---|---|
| Merchant stage (derived, ONB-01) | Live | Approved, Configuring | KYB in review | KYB rejected | Captured |
| `kyb_status` | APPROVED | | PENDING | REJECTED | |
| KYC document | ACCEPTED | | UPLOADED, expired | REJECTED | |
| Check result | PASS | | REVIEW | FAIL, ERROR | |
| Payment request / push | SUCCESS | PENDING, SENT | TIMED_OUT | FAILED, CANCELLED_BY_USER | |
| Reference | ACTIVE | | | | CONSUMED, EXPIRED, CANCELLED |
| C2B decision | ACCEPTED | | SUSPENSE | REJECTED | |
| Suspense case | | IN_REVIEW, REFUND_PENDING | OPEN (danger past SLA) | | CLOSED |
| Webhook | DELIVERED | PENDING | FAILED | DEAD | |
| Payout | SUCCESS | RECEIVED, VALIDATED, FUNDS_RESERVED, APPROVED, SUBMITTED | PENDING_APPROVAL, UNKNOWN | FAILED, RETURNED | CANCELLED |
| Batch | COMPLETED | RECEIVED…PROCESSING | PENDING_APPROVAL, PARTIALLY_COMPLETED | REJECTED | CANCELLED |
| Payout attempt | SUCCESS | CREATED, SUBMITTED, ACCEPTED | UNKNOWN | FAILED | |
| Screening `result` | CLEAR | | REVIEW | HIT, ERROR | |
| Beneficiary `verification_status` | VERIFIED | | UNVERIFIED, NAME_MISMATCH | FAILED | |
| Name enquiry `result` | MATCH | | PARTIAL_MATCH | NO_MATCH, ACCOUNT_NOT_FOUND, ERROR | |
| Payout reference rows (bank, provider, funding account, route, beneficiary) | ACTIVE | | | | DISABLED |
| Ledger hold | CAPTURED | ACTIVE | ACTIVE past `expires_at` | | RELEASED |
| Ledger account | ACTIVE | | FROZEN | | CLOSED |
| Ledger control (FIN-03) | healthy | | | any break | |

`psp_payout` and `psp_ledger` declare these as `ENUM`s, so their values are exact. `psp_collection`
stores statuses as `VARCHAR(30)` with no constraint: its values come from the spec and the collection
service, so confirm them in the contract before coding a map.

## Derived and in-between states

- **Merchant stage** (ONB-01) and **effective PSP status** (ONB-02 header) are derived, never stored:
  compute them in the BFF; the portal shows what it returns.
- **Waiting for sync:** a feature switched on in identity before the service's `merchant` row exists
  (`identity_synced_at` null) → Collection/Payout tabs read-only with that banner.
- **Not yet posted:** `received_payment.ledger_entry_id` null → show "Not yet posted" and its age.
- **SLA:** suspense `created_at` + configured SLA → time left, flagged when past.
- **Stale balance:** no `payout_account_balance` report within the configured interval → flagged.
- A payout's UNKNOWN is settled only by a status query; never offer "retry" while an attempt is
  UNKNOWN, SUBMITTED or ACCEPTED (`uq_pa_one_live`).

## Cross-links (every one is a link on screen)

`origin_reference` `suspense_case:<id>` → COL-04 · `source_reference` `received_payment:<id>` → COL-01,
`payout:<id>` → PAY-01 · hold `payout:<payout_id>` → PAY-01 · `refund_payout_reference` → PAY-01 ·
every dashboard figure → its filtered list · every reconciliation break → both sides.
