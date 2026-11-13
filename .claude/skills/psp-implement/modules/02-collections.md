# Module brief 02: collections (COL-01 … COL-08)

Folder `src/features/collections/`. Workspace Collections; read-only for onboarding, payout and
finance. Sources: spec → *Collections features*; `docs/sql/Egroup-*-dump.sql` (`psp_collection`:
`payment_request`, `push_attempt`, `push_attempt_event`, `payment_reference`, `received_payment`,
`provider_c2b_message`, `suspense_case`, `merchant_webhook`, `merchant_webhook_attempt`,
`payment_provider`, `collection_account`, `merchant_collection_account`, `fee_plan`,
`fee_plan_tier`, `merchant_service_fee_plan`, `outbox_event`). Statuses here are `VARCHAR`: confirm
values in the contract.

**Prerequisite:** brief 00 parts 1–6 (Timeline, JsonViewer, Money, MaskedValue, ConfirmActionDialog).

## Status (2026-11-12)

COL-01 and COL-02 built on `feature/02-collections` against contract → *Collections — /collections*.
Pages: `/collections/requests` and `/collections/payments` (lists, with detail pages by
`public_id`) and `/collections/references`. Decided: reference codes follow the database
(`^[1-9][0-9]{5,11}$`, 6–12 digits) with the Damm check, reusing `src/lib/damm.ts` rather than a
new `damm.ts` (open question 8: the dump's sample codes fail Damm); statuses are backend enums,
labelled in `model.ts`; suspense SLA deadlines come from the BFF (`sla_deadline_at`); bulk webhook
resend is supervisor-only. Search links payment requests and received payments to their pages;
reference results stay unlinked (the lookup needs the paybill).

COL-04 built on `feature/02-collections-suspense` against contract → *Suspense queue*: `/collections/suspense`
(status tabs with totals, overdue flag) and `/collections/suspense/[id]` (take, allocate with an
eligibility-explaining picker, refund, write off). Decided: a supervisor resolves OPEN or IN_REVIEW
cases directly; allocate and refund need a note like write-off's reason; reason labels in
`suspense.ts`. A raw C2B case carries its decimal `raw_amount`.

Payment requests show the full payer number, the provider and the fee split (provider charge +
PSP commission from the collection service): product owner's decision 2026-11-12, contract open
question 11. COL-05 built on `feature/02-collections-webhooks`: `/collections/webhooks` and
`/collections/webhooks/[id]` (attempts, payload, resend one; supervisors resend a merchant's DEAD
ones after confirming the count and URL). Decided: new code `psp.webhook.bulk_resend`, supervisor
only. Every list moved to CREAW's layout (stat tiles from BFF totals, toolbar, server sorting, row
menus, phone cards). COL-03 built on `feature/02-collections-messages`: `/collections/messages` and
its detail (raw payload, payment and suspense links); payers shown in full (product owner,
2026-11-12). COL-06 built: `/collections/providers` (providers with their paybills, linked
merchants, reference length; supervisors disable or re-enable with a reason). COL-07 built:
`/collections/fee-plans` and its detail (bands, service-calculated preview, usage; create with
bands, disable refused while in use). Decided: plans are fixed once created; bands may not overlap.
COL-08 built: the dashboard tops the Collections home (opens on today, EAT;
7 days, 30 days or custom), every figure from the BFF and linking to its list, which now opens
filtered from the URL. Module 02 complete; browser verification per role pending (`/psp-verify`).

COL-08 analytics revised 2026-11-13 (with PAY-11, PR #3; contract → Collections dashboard →
Analytics fields): only figures the business acts on. Period tiles (collected with share matched
automatically, fees charged, push success rate, time to pay) each compared with the previous
period of equal length; line reports of money collected (previous period dashed) and push success
rate per bucket; top 5 merchants. Dropped the source and provider charts and the request-count bars;
the paybill table gains the provider. Payments list gains `merchant` and `currency` filters.

STK pushes and money cards (2026-11-13, PR #4; contract → STK pushes and Lists → Money cards):
`/collections/pushes` lists every push attempt (its own menu item; the requests / pushes /
received-payments tab bar was removed 2026-11-13, the menu already links each; `psp.collection.view`), with the payer's full number as on requests (decided with the
user), provider result codes verbatim, end time and duration. Every list with money (requests,
payments, suspense, pushes; payouts, bulk files, approvals, attention, screening) shows money cards:
the BFF's sums over the filtered list, never added up in the browser.

## Build order

1. **COL-01 payments** — requests list and detail (reference, push attempts with X-07 timeline,
   fallback SMS id, received payment, webhooks, ledger entry); received payments list and detail
   (source: push attempt or raw C2B, allocation, suspense case, ledger entry, webhooks). "Not yet
   posted" with age when `ledger_entry_id` is null. Same receipt from STK and C2B = one payment with
   both messages shown.
2. **COL-02 reference lookup** — code as typed + paybill picker; strip spaces/dashes/NBSP; 9–11
   digits and the **Damm check** in the portal before any request ("Invalid reference" otherwise);
   show grouped `482 913 859`, status, service, merchant, rule, expected amount, expiry/consumed,
   linked request and payments.
3. **COL-03 paybill messages** — per paybill, stage, decision, reason, time filters; `bill_ref_raw`
   verbatim; raw payload in JsonViewer. Read-only.
4. **COL-04 suspense queue** — status tabs, reason filter, SLA countdown/overdue flag; Take case
   (agent → IN_REVIEW with notes); Allocate / Refund / Write off (supervisor). Allocate only when a
   received payment exists; service currency must match and merchant `identity_status` ACTIVE (the
   picker shows only eligible services and explains exclusions). Refund shows REFUND_PENDING and the
   payout link until it closes. Closed cases are final.
5. **COL-05 webhooks** — by status, event, merchant; attempts with HTTP status, time, error; resend
   one FAILED/DEAD; resend all DEAD for a merchant (confirm with the count and the merchant's current
   URL). Same idempotency key and payload: say so in the dialog.
6. **COL-06 providers and paybills** — list with linked merchant counts and reference code length;
   disable/re-enable with reason (`psp.provider.manage`); no credentials or endpoints shown.
7. **COL-07 fee plans** — plans with bands (whole money, `percent_bps ≤ 10000` shown as %, max ≥
   min), disable (blocked while a current window uses it: show which), usage list, **fee preview from
   the service**.
8. **COL-08 dashboard** — the six figures for a period, each linking to its filtered list.

## Decided design

| Concern | Design |
|---|---|
| Damm check | Pure function in `src/features/collections/damm.ts` with exhaustive tests (single-digit and adjacent-swap errors rejected); the BFF checks again |
| Phone search | POST body only; results show masked numbers |
| Suspense roles | Agents don't see Allocate / Refund / Write off at all; an IN_REVIEW case shows "Waiting for a supervisor to resolve" instead |

## Done when

Every COL rule has a test, the agent/supervisor/other-team views are checked in the browser, every
dashboard figure links to a list showing the same count, and the gate is green.

## Raise these; don't decide them alone

The SLA value and its source; suspense `reason_code` list and labels; whether webhook bulk resend
needs supervisor rights; collection status values not in the spec.
