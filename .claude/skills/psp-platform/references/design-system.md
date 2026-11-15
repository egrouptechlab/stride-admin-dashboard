# Design system: how PSP screens look and behave

The portal is an operations tool for people who move money all day. Design for **speed of reading,
certainty about state, and no accidental money movement**. Calm, dense, legible; colour only where it
carries meaning. Reuse the components in `src/components/ui` and `src/components/data-table` before
designing a new one; a new pattern is added there, once, with a test, and then used everywhere.

## Contents

- Tokens and theme · Page anatomy · Tables · Detail pages · Money · Protected data · Status ·
  Timelines and JSON · Forms and dialogs · Dangerous and two-person actions · Dashboards ·
  Loading, empty, error and pending states · Time · Copy · Accessibility · Responsive

## Tokens and theme

- Colours are tokens in `src/app/globals.css` (`@theme inline` + `:root`), never hex in components.
  Legacy `creaw-*` and `pillar-*` tokens are being replaced by neutral PSP tokens (brief
  `00-foundation`): `--psp-*` for brand, surface, ink, line, and the five status tones. Until then,
  use the existing tokens through `StatusBadge` tones, not raw hex (status-badge.tsx still has hex:
  moving it to tokens is part of 00).
- Colour balance follows the logo: ~60% neutral grey (canvas, cards, lines, text; no blue tint),
  ~30% brand blue (`primary`: buttons, links, active nav, focus), ~10% logo orange (`psp-accent`)
  for identity and highlights: the header's orange→blue stripe, the active nav marker, the selected
  tab, period and page (orange text is `psp-accent-strong`), eyebrows, and the page's main create
  button (`Button variant="accent"`, filled `psp-accent-solid`). Never orange on alerts or badges,
  where it would read as a warning; no workspace accent is orange.
- Surfaces are flat (decided 2026-11-14): a white card with a `psp-line` border and one corner
  radius, `rounded-xl`; no shadows, no gradient washes. The header's orange→blue stripe is the one
  identity mark. A tile's `tone` colours only its icon; a record's header carries a 4px left edge in
  the workspace accent. Table header rows and panel headings are `psp-header`, a warm stone kept
  clear of the status tints and the orange highlight. All of this is guarded in
  design-tokens.test.ts.
- Type comes from seven steps, each with its line height: `text-caption` 12, `text-note` 13,
  `text-body` 14, `text-title` 16, `text-heading` 20, `text-figure` 26, `text-display` 34. No pixel
  sizes and no Tailwind steps (`text-sm`…) in components. Inter sets the interface; money and big
  figures take the `figures` utility (IBM Plex Sans, tabular numerals): `Money` and `StatTile`
  already do.
- One component per pattern (guarded in shared-components.test.ts): `StatTile` for every figure
  tile (lists, money cards, dashboards), `Panel` for every titled panel, and `TABLE` from
  `components/ui/table-styles.ts` for static tables, matching `DataTable`.
- Sidebar items carry their icon on a soft tile (solid brand when active), spaced `space-y-1.5`.
- Brand colour marks identity and primary actions only. Status colours mean status only.
  Red is reserved for failure and destructive actions, never decoration.
- Workspace accents identify *where* you are (sidebar marker, record edge), never status, and
  stay apart from each other and from the brand blue: Onboarding teal, Collections cerulean,
  Payouts plum, Finance navy, Admin slate.
- Light theme first; every token pair must keep WCAG AA contrast (4.5:1 text, 3:1 large text and UI).
  `src/test/design-tokens.test.ts` guards tokens: extend it for new ones.

## Page anatomy

Every page, top to bottom:

1. `PageHeading`: the title goes to the portal header; the page shows a breadcrumb whose workspace
   links to its home and whose last step is the page (`aria-current`).
2. Primary action (right of the heading) only when the user holds its permission.

A workspace home lists only the pages that exist for the user (no spec ids, no "coming soon");
under a dashboard they shrink to a compact "More in …" list.
3. Filter bar (`ListToolbar`): search, status segmented filter, merchant, currency, date range.
   Active filters show as removable chips; "Clear filters" resets to the default (newest first).
4. Content: table, board, or detail tabs.

Global search (X-03) lives in the header on every page; it shows what it detected ("Reference code",
"Provider receipt", "Phone number") before results.

## Tables

- Lists follow CREAW's layout (decided 2026-11-12) through `RegisterLayout`: stat tiles
  (`ListStats`, figures from the BFF's `totals`, never summed from one page), optional tabs, the
  `ListToolbar` (search, filters with `toolbarSelectClass`, the main action), then the table card
  with centred `Pagination`. Columns the BFF sorts by are marked with `serverSortable`; every row
  has a `RowActions` menu (open, plus the record's next actions); under 768px rows stack as
  labelled cards (DataTable does this from string headers).
- `DataTable`, server-paged. Default sort newest first; sortable columns only where the
  BFF sorts.
- Column order: identifier → who (merchant) → what (service, rail, purpose) → amount(s) → status →
  time. Row click opens the detail page or drawer; row actions in `RowActions`, permission-gated.
- Amount columns right-aligned, tabular figures (`tabular-nums`), currency code in the header when the
  list is one currency, in the cell otherwise.
- Identifiers (`public_id`, receipts, reference codes) in monospace, copyable, truncated in the middle
  with the full value in a tooltip.
- Show totals for the current filter where the BFF returns them (`ListStats`), never computed from one
  page.
- 25 rows by default; the pagination shows the total count.

## Detail pages

- Header: title (merchant name, payout reference…), `StatusBadge` + `status_description`, key amounts,
  and the actions the user may take.
- Tabs or `RecordSection`s for the spec's tabs (ONB-02) or parts (PAY-01 detail). A **History** tab on
  every merchant, payout and case (X-05).
- Linked records are links (see domain → Cross-links), with the target's status beside them.
- Timestamps block: created, updated, and the lifecycle times (`submitted_at`, `resolved_at` …).

## Money

- Always `KES 12,500`: ISO code, space, thousands separators, no decimals; negative as `−KES 1,200`
  in danger tone only when negative means a problem (a break), otherwise neutral.
- One shared formatter (`formatMoney(amount: string | bigint, currency)` in `lib/format.ts`, added by
  brief 00). Never `toFixed`, never `Number()` on a large amount, never `Intl` with fraction digits.
- Breakdowns show the arithmetic: Amount · Fee · Total debit (payout) or Amount · Fee · Net
  (collection), labelled with who pays the fee.
- Money inputs: integer only, thousands separators while typing, currency code as a prefix, min/max
  from the service shown as helper text. A fee or route **preview** shows the service's answer with a
  "Calculated by the collection/payout service" note; never a client-side estimate.

## Protected data

- Masked values render as the service sends them (`••••• 4821`), with a lock icon and the tooltip
  "Masked for privacy". No "reveal" control exists on PSP screens.
- Secrets (client secret, ONB-10) show once in a dialog with copy, a warning that they won't be shown
  again, and an explicit "I've stored it" close. Never in a toast, never re-rendered after close.
- Vault paths for credentials show as plain monospace text.

## Status

- `StatusBadge` with the module's `{label, tone}` map (domain.md → Status vocabularies). Dot variant
  for account-like statuses. Never colour alone: the label is always there.
- Age and deadline badges: "3 h left" (warning under 25% of the SLA), "Overdue 2 h" (danger).
- System health lights (FIN-03 ledger controls in the header for every team): green dot "Books
  balanced" / red "Ledger break: 3" linking to FIN-03.

## Timelines and JSON

- X-07 timeline: vertical, oldest at top, one row per event: from → to status badges, source chip
  (`API`, `CALLBACK`, `POLLER`, `STATUS_QUERY`, `OPS`, `SYSTEM`), provider result code and message
  verbatim in monospace, time in EAT. Attempts group their events under a header (attempt n, provider,
  status).
- Raw payloads open in a read-only JSON viewer (drawer, monospace, collapsible, copy button). Never
  editable, never pretty-printed with values changed.

## Forms and dialogs

- `ModalForm` / `ActionDialog` for single-record writes; full pages only for multi-step capture
  (ONB-03 capture, PAY-02 upload, FIN-06 adjustment).
- Labels above fields, helper text for format rules ("Merchant code: 3–8 letters or digits, starting
  with a letter"), errors under the field from `fieldErrors` and a `FormBanner` for the rest.
- Validate on blur and on submit; never block typing. Disable submit only while busy; show a spinner in
  the button and keep the dialog open on failure.
- Read-only copied fields (identity data on collection/payout tabs) render as text with "Managed in
  identity", not as disabled inputs.

## Dangerous and two-person actions

- Anything that moves money, closes a case, revokes access, freezes accounts or posts to the ledger
  uses a confirmation dialog that **restates the effect in numbers**: "Approve payout of KES 250,000 to
  ••••• 4821 (Equity Bank)". The confirm button names the action ("Approve payout"), never "OK".
- Reasons are required inputs where the spec says so; the confirm button stays disabled until filled.
- Makers see their own item in the approval queue as read-only with "You made this; another approver
  must decide." No approve button, rather than a button that fails.
- FIN-06 adjustments: a balanced-entry editor showing running debit and credit totals and the
  difference; submit only when balanced, one currency, at least two lines.

## Dashboards

Every workspace dashboard (COL-08, PAY-11, FIN-09) has the same three bands, in this order
(decided 2026-11-15; guarded in shared-components.test.ts):

1. **Needs attention** (`AttentionList`): every figure someone must act on now, whatever the
   period. A row per waiting item, failures before queues, with its figure, its age or worst case
   ("Most at Baraka Hardware (3)") and a link to the screen that deals with it; items at zero fold
   into one linked "Nothing waiting in …" line. A "now" figure never also gets a panel lower down.
   Each feature builds its rows in `dashboard-attention.ts`.
2. **This period** (`PeriodStatement`): the period picker on the band it changes, then the period's
   headline figures side by side in one band, in Plex. Each figure has its change against the
   previous period of equal length, cut to the same elapsed time while the period runs ("previous
   day to 10:40"; percent for money, points for rates) and, where the BFF sends
   buckets, its own trend line with the previous period dashed. Rates show their base ("1,204 of
   1,309"); small samples are labelled. The full chart waits behind "Show the chart".
3. **Breakdowns** (`BreakdownList` in `BreakdownGroup`s, "Where it came from / went" and "What went
   wrong"): which merchants, paybills, statuses, rails, providers or failure codes, one row each
   with its exact figure and a thin bar (a share of the total, a rate, or a size against the
   largest). One tint for every bar; danger only for rows that count failures. Every row opens
   the filtered list behind it.

The BFF counts, sums and rates every figure; bars and trend lines only size marks
(`components/dashboard/metrics.ts`). Tables beat charts for "which one is failing".

## Loading, empty, error and pending states

| State | Pattern |
|---|---|
| Loading | Skeleton rows matching the table's columns (`TableState`), not a spinner on a blank page |
| Empty (no data) | What the list holds and what fills it ("No payouts yet. Payouts appear when a merchant sends one.") |
| Empty (filters) | "No results for these filters" + Clear filters |
| Error | `AlertBanner` warning with a retry hint; the rest of the page still renders |
| Forbidden | Page → "Page not found" (`notFound()`); action → the 403 message in the dialog |
| Pending (cross-service) | Info banner naming what we're waiting for ("Waiting for sync with the collection service"), the in-between status badge, and refresh on arrival |
| Stale edit | Banner "Changed by someone else" with the fresh values and a "Review changes" action |

## Time

- `formatDateTime` (in `lib/format.ts`, added by brief 00 beside `formatDate`) in EAT with the zone:
  `11 Nov 2026, 14:05 EAT`; relative ("5 minutes ago") only
  beside an absolute time, for ages and SLAs. Date pickers pick EAT days.

## Copy

- Sentence case, plain words, the user's language ("Approve payout", not "Submit approval").
- Errors say what happened and what to do, then the service code: "The approver cannot be the maker.
  Ask another approver. (ck_appr_four_eyes)".
- Status labels are the model's map, not raw codes.

## Accessibility

- Keyboard reachable everything; visible focus ring (`--ring`); dialogs trap and restore focus
  (Base UI does this; don't break it).
- Tables have real headers; icon buttons have `aria-label`; status is text, not only colour.
- Live regions announce async results (toast via `sonner`, with the same text in the dialog).
- Targets at least 24×24 px; body text at least 14 px.

## Responsive

Desktop first (1280–1600 px is the working size), usable at 1024 px, readable on a phone for
look-ups: tables become stacked cards under 768 px, no horizontal page scroll, side gutters 16 px.
