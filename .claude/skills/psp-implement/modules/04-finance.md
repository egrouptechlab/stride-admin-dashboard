# Module brief 04: finance (FIN-01 … FIN-09)

Folder `src/features/finance/`. Workspace Finance; balances and holds viewable by payouts; the FIN-03
light is visible to every signed-in team. Sources: spec → _Finance features_ and the chart of
accounts; `docs/sql/ledger_schema.sql` (`ledger_account` with `version`, `ledger_entry`,
`ledger_entry_line` with `balance_after`, `ledger_hold`); reconciliation compares against collection
and payout data through the BFF.

**The ledger is the book of record.** Every balance comes from `psp_ledger`; collection and payout
figures appear only to reconcile against it.

**Prerequisite:** brief 00 parts 1–6.

## Progress

Phase 1, "read the books", built on `feature/04-finance-ledger` against contract → _Ledger_
(approved 2026-11-13):

- **FIN-03:** `/finance/controls` plus the header light for every signed-in staff member.
- **FIN-02:** `/finance/accounts`, `/finance/accounts/[id]` (statement) and `/finance/entries/[id]`.
  Global search `LE-…` lands on the entry.
- **FIN-01:** `/finance/balances`, with freeze and unfreeze.
- **FIN-05:** `/finance/holds`.

Decided with it:

- `psp.payout.view` reads balances and holds. The Finance workspace opens read-only for payout
  viewers (`readsWith`) without changing where they land.
- The controller freezes and unfreezes with a reason; no second person.
- The light is for all staff; the controls page is for ledger viewers only.

The mock ledger is derived from the seeded payments and payouts. Payout writes made later in mock
mode don't post entries; FIN-04 shows those as breaks.

FIN-04, built on `feature/04-finance-reconciliation` (stacked on phase 1) against contract →
_Reconciliation_ (approved 2026-11-13): `/finance/reconciliation`, the four checks as tiles and each
check's breaks with links to both sides. Linked from Ledger controls and the Finance menu.

Decided with it:

- The period defaults to the last 7 EAT days, today included. Suspense and float are compared as
  they stand now.
- A payment under 15 minutes old counts as "posting", not a break. Float is compared to the cent.
- `PSP_FINANCE_ANALYST` gains `psp.collection.view`, read-only, to open the collections side of a
  break; Collections is now `readByOtherTeams`.

FIN-06, built on `feature/04-finance-adjustments` against contract → _Adjustments and reversals_
(approved 2026-11-14): `/finance/adjustments` (waiting, posted, rejected, reversals),
`/finance/adjustments/new` (the balanced-entry editor), `/finance/adjustments/[id]` (approve or
reject), and "Reverse entry" / "Prepare adjustment" on the entry page.

Decided with it:

- Adjustments are maker-checker: one person in Finance prepares, another approves, and only
  approval posts (`ck_adj_four_eyes`). Reversals post at once, with a reason.
- Entries tied to a payout hold can't be reversed (`HOLD_ENTRY`); they're fixed through the payout.
- Each account appears once in an adjustment. The posted entry's `created_by` is the preparer; the
  approver is on the adjustment.
- The FIN-06 card is Finance's (a posting screen); ledger viewers reach the read-only list from the
  menu.

FIN-08, built on `feature/04-finance-revenue` against contract → _Revenue and costs_ (approved
2026-11-14): `/finance/revenue`, the three tables, net revenue per currency and the breaks against
`FEE_REVENUE` and `PROVIDER_FEE_EXPENSE`, each linking to that account's statement for the period.

Decided with it:

- Opens on this month to date (EAT); up to 366 days.
- Reading needs `psp.ledger.view` (the FIN-08 card moved from `psp.report.view`); CSV export also
  needs `psp.report.view`.
- The mock ledger now posts the provider's charge with each capture (`PAYOUT_PROVIDER_FEE`), as
  `capture_hold` does. The seeded returned payout's charge was never posted: a deliberate break.

FIN-07, built on `feature/04-finance-float` against contract → _Float funding and sweeps_
(approved 2026-11-14): `/finance/float`, with float in transit (open amount, left over and their
ages), sweeps on their way, payout floats and paybill clearing, and three guided forms (record
funding, start a sweep, record a landing), each showing the two lines it posts.

Decided with it:

- One person in Finance posts; no second approver.
- A sweep may land short; the shortfall stays in transit until an adjustment clears it.
- The BFF keeps each sweep's reference and description (`float_sweep`); its two entries share
  `source_reference` `float_sweep:<id>`.
- The FIN-07 card is Finance's (a posting screen); ledger viewers read the page from the menu.

FIN-09, built on `feature/04-finance-overview` (PR #13) against contract → _Finance dashboard_ (approved
2026-11-14): the dashboard at the top of the Finance home, as COL-08 and PAY-11 are on theirs.

Decided with it:

- Only what finance acts on. In: net revenue, fees earned and provider charges against the
  previous period, net revenue per bucket, and reconciliation breaks, adjustments to approve,
  expired holds and money left in float in transit. Out: ledger controls (the header light),
  payout approvals, float thresholds and screening (PAY-11), frozen accounts, merchant funds held.
- Opens on today (EAT) with the shared period choices. The revenue figures are FIN-08's, so a
  period is 1 to 366 days; the "now" figures ignore it, and reconciliation always covers FIN-04's
  default 7 days so the tile and the page it opens agree.
- Ledger viewers only (`psp.ledger.view`); payout viewers who only read balances and holds see the
  feature cards alone.

Next: brief 05.

## Build order

1. **FIN-03 ledger controls** — trial balance per currency, unbalanced entries, accounts whose
   stored balance ≠ sum of lines; healthy = equal totals and zero rows. Header light for every team.
2. **FIN-02 statements and entries** — account statement for a date range (opening, lines with
   `balance_after`, closing; closing = stored balance when the range ends today); entry detail with
   all lines, type, source, idempotency key, effective date, creator, reversal links both ways.
   `source_reference` links to COL-01 / PAY-01.
3. **FIN-01 merchant balances** — available, reserved, total, status, active holds per merchant and
   currency; freeze/unfreeze with reason (controller), with the effect stated ("payouts stop and
   incoming money cannot be credited").
4. **FIN-05 holds** — ACTIVE holds by age, amount, merchant, payout status; past `expires_at`
   flagged; links to the payout (chase via PAY-04). No close action here.
5. **FIN-04 reconciliation** — the four checks, each listing breaks with links to both sides; no
   "fix" button: fixes happen at the source or via FIN-06.
6. **FIN-06 adjustments and reversals** — reverse (reason; once only; shows the mirror lines before
   confirming); adjustment editor: account picker (ACTIVE only), debit/credit per line (never both),
   running totals and difference, one currency, ≥ 2 lines, whole numbers, description and the source
   reference it corrects; idempotency key per submission. Negative-balance refusals shown with the
   service code.
7. **FIN-07 float funding and sweeps** — fund float, start sweep, complete sweep, each as a guided
   form that shows the two lines it will post; `FLOAT_IN_TRANSIT` balance with age.
8. **FIN-08 revenue and costs** — fees by merchant/service and merchant/destination type, provider
   charges by provider/rail, net revenue; difference against ledger movements shown as a break.
9. **FIN-09 finance dashboard** — on the Finance home: the period's revenue against the previous
   period, and what waits for finance now; every figure opens the screen that shows it.

## Decided design

| Concern    | Design                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Arithmetic | The adjustment editor's running totals use `BigInt` on whole-unit strings; the BFF/ledger is the authority and its refusal wins |
| Statements | Server-paged lines; opening and closing from the BFF, never summed across pages in the browser                                  |
| Exports    | CSV of the current filter built from the BFF's rows (existing `export-button`), only with `psp.report.view`                     |

## Done when

Every FIN rule has a test (balanced-entry editor rules especially), analyst/controller/payout-view
roles are checked in the browser, reconciliation links open both sides, and the gate is green.

## Raise these; don't decide them alone

Who may unfreeze; a fiscal calendar beyond calendar months (FIN-08 opens on this month to date);
which accounts allow negative balances; export formats finance needs.
