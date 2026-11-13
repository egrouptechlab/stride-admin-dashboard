# Module brief 03: payouts (PAY-01 … PAY-11)

Folder `src/features/payouts/`. Workspace Payouts; read-only for collections and finance. Sources:
spec → _Payout features_; `docs/sql/payout_schema.sql` (ENUMs are exact: payout, batch, attempt,
screening, verification, name enquiry, webhook statuses); `psp_ledger.ledger_hold`.

Lifecycle: RECEIVED → VALIDATED → FUNDS_RESERVED → (PENDING_APPROVAL → APPROVED) → SUBMITTED →
SUCCESS | FAILED | UNKNOWN; also CANCELLED, RETURNED. UNKNOWN settles only by status query.

**Prerequisite:** brief 00 parts 1–6.

## Progress

PAY-01 built on `feature/03-payouts` against contract → _Payouts — /payouts_ (approved 2026-11-12):
`/payouts/list` (server-paged, filters for status, merchant, rail, destination type, origin and
period; purpose, provider and batch by URL) and `/payouts/list/[publicId]` (destination snapshot,
money and ledger hold, route and funding account, attempts timeline, provider messages with
numbers masked by the BFF, approvals, screening, webhooks). Decided with it: collections and
finance hold `psp.payout.view` read-only, and a workspace other teams only read doesn't decide
where they land after sign-in; filters list every rail and destination type in the schema.
PAY-03 built against contract → _Payout approval queue_ (approved 2026-11-12): `/payouts/approvals`,
cards oldest first in two queues (staff; merchants' own, read-only), approve and reject dialogs.
Decided with it: approval waits for open screening (409 `SCREENING_OPEN`; rejection still
allowed); a rejected payout ends CANCELLED with its hold released, a rejected batch REJECTED with
its payouts cancelled; every payout viewer sees the queue, only approvers decide.
PAY-04 built against contract → _Payouts needing attention_ (approved 2026-11-12):
`/payouts/attention` with tabs Unknown, Stuck and Can retry (retryable payouts shown here, decided),
status query run at once and disabled while in flight, retry behind a confirmation with no reason
(decided). The BFF decides the reason and the stuck threshold; the portal never offers a retry while
an attempt is live (409 `LIVE_ATTEMPT`).
PAY-05 built against contract → _Screening review_ (approved 2026-11-12): `/payouts/screening` with
Open and Closed tabs and a check filter; false positive or confirmed hit, each with a required note
kept on the audit row; never the payout's maker (403 `FOUR_EYES`). A confirmed hit cancels the payout
and releases its hold.
PAY-02 built against contract → _Bulk payout files_ (approved 2026-11-12): `/payouts/batches` list
and `/payouts/batches/[publicId]` (progress, every invalid row with field and reason, error
download built from the BFF's result, cancel before processing), upload dialog with the CSV template
at `/templates/bulk-payouts.csv`. Decided: CSV only, one template for every destination type, a file
with any invalid row rejected whole, 5,000 rows and 5 MB; staff uploads always wait for a second
person unless the merchant's new `auto_approve_staff_payouts` is on (payout setup, switched by a
payout approver with a reason; open question 12 for the payout team).
PAY-06 built against contract → _Beneficiaries_ (approved 2026-11-13): `/payouts/beneficiaries`
with filters across merchants and destination details, plus per-beneficiary enquiry history.
Payout viewers read; `psp.beneficiary.manage` gates adding, enquiries and status changes. Add uses
active banks and mobile providers from `/payouts/options`; saved destinations remain masked, and
disabling an active settlement account waits until another is designated.
PAY-07 built against contract → _Float_ (approved 2026-11-13; one-hour stale interval, provider cents
preserved, and an opaque BFF version token): `/payouts/float` lists masked funding accounts, latest
balances and history. Payout viewers and finance read; `psp.payout.status_query` gates balance
queries and `psp.route.manage` gates threshold edits. Queries remain pending until a report arrives.
PAY-08 built on `feature/03-payouts-routes` against the approved contract → _Routes and funding_:
`/payouts/routes` with service-backed route previews, route editing, provider and funding-account
status controls, and bank rail capabilities. Provider-specific routes precede catch-all routes, then
lower priority and route ID; disabled providers and accounts are excluded from previews and new
payouts, not payouts already submitted. Status changes require a trimmed 3–255 character reason.
PAY-11 built on `feature/03-payouts-dashboard` (PR #3) against contract → _Payouts dashboard_ (approved
2026-11-13, with analytics): the dashboard leads the Payouts home, opening on today (EAT). Period
figures count payouts created in the period; approvals, attention, screening, float and webhooks
are the state now. Analytics: paid out and fees per currency, overall success rate, p50/p95 time to
pay, per-bucket trends, paid by destination type, top five failure codes. Decided with it: GET
`/payouts` gains `currency` and `failure_code` filters so every count opens a matching list.
Revised the same day, with COL-08: period tiles (paid out, fees charged, success rate, time to pay)
each compared with the previous period of equal length; line reports of money paid out (previous
period dashed) and success rate per bucket; top 5 merchants. Dropped paid-by-destination-type and
the payout-count bars.

## Build order

1. **PAY-01 payouts** — list (merchant, client reference, purpose, origin, recipient, masked
   destination, rail, amount/fee/total debit, status, failure code, created) and detail: destination
   _snapshot_, route and funding account, attempts with timeline and provider messages, approvals,
   screening, ledger hold (`payout:<id>`), batch, webhooks. `origin_reference` links to its source.
   FAILED/RETURNED always show `failure_code` and `failure_detail`.
2. **PAY-03 approval queue** — staff-approvable items (made by staff or platform jobs); merchant
   approvals read-only. Each card: maker, amount + fee, beneficiary with verification status,
   screening, merchant's payouts today vs `daily_limit`. Approve / reject (comment required; releases
   the hold). **Maker sees no buttons**; one decision per person (`uq_approval_once`).
3. **PAY-04 needing attention** — UNKNOWN, or SUBMITTED/ACCEPTED older than the provider's
   `max_unknown_age_seconds`; oldest first. Status query now; retry only when the last attempt FAILED
   with `failure_is_final = FALSE`. **Never** a retry control while an attempt is UNKNOWN, SUBMITTED or
   ACCEPTED. Provider codes verbatim.
4. **PAY-05 screening** — HIT/REVIEW results; close as FALSE_POSITIVE (continues) or CONFIRMED_HIT
   (cancels and releases): confirmation restates the effect.
5. **PAY-02 bulk files** — upload for a merchant; per-row validation results; batch progress through
   its statuses; cancel before processing; duplicate file hash or batch reference refused with a link
   to the existing batch; one currency; summary counts and amounts.
6. **PAY-06 beneficiaries** — list, name enquiry history (`returned_name`, `match_score`, result),
   run enquiry, disable/enable; destination fields by type.
7. **PAY-07 float** — funding accounts with latest balance, source and time, threshold, below-
   threshold and stale flags, history; request balance query; edit threshold (whole number).
8. **PAY-08 routes, funding accounts, banks** — route editor (rail must fit destination type; bands
   whole, `min ≥ 1`; priority), **route preview from the service**; enable/disable funding accounts and
   providers; banks with PesaLink/EFT support.
9. **PAY-09 fee plans** — as COL-07 plus `rounding_mode` and per-destination-type assignment.
10. **PAY-10 webhooks** — as COL-05 for payout events.
11. **PAY-11 dashboard** — the seven figures for a period, each linking to its list.

## Decided design

| Concern        | Design                                                                                                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Approve dialog | "Approve payout of KES 250,000 to ••••• 4821 (Equity Bank)?" with fee and total debit, screening summary and today-vs-limit; button "Approve payout"             |
| Double payment | Retry/status-query buttons disabled while the request is in flight and keyed by idempotency key; the attempt list refreshes after                                |
| Batch rows     | Validation errors per row in a table with row number and field; download of the error list built from the BFF's result, never re-parsing the file in the browser |

## Done when

Every PAY rule has a test (especially four-eyes, no-retry-while-live, rejection comment), the
operator/approver/maker/other-team views are checked in the browser, dashboard figures match their
lists, and the gate is green.

## Raise these; don't decide them alone

File format for bulk uploads and the template download; which payouts show in the staff queue when
origin is ambiguous; rails and destination types the UI should list now.
