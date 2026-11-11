# PSP portal review checklist

Each item says what to look for and why it matters here. Severity is the default; a finding without a
reproducible failure scenario drops to INFORMATIONAL.

## Contents

- Pass 1, CRITICAL: Money · Permissions and separation of duties · Protected data · Writes ·
  Cross-service state · Contract and mock fidelity · Server/client boundary · Input trust
- Pass 2, INFORMATIONAL: UX and design system · Accessibility · Conventions · Performance · Tests ·
  Docs and artefacts · Readability
- Severity · Suppressions

## Pass 1: CRITICAL

### Money

- An amount parsed or held as a JS `number` where it can be large or fractional; arithmetic with
  `+`/`*` on amounts; `parseFloat`, `toFixed`, `Math.round` on money.
- A fee, limit, route or total **computed in the portal** instead of shown from the service or BFF
  (rule 6), or a total summed from one page of a list.
- Money inputs that accept fractions, negative values where not allowed, or lose digits; amounts
  displayed without the currency or with decimals.
- A confirmation for a money-moving action that doesn't restate amount, fee and destination.

### Permissions and separation of duties

- A page without `hasPermission` → `notFound()`; an action without its check **before** the API call;
  a component deciding access from role names instead of server-computed `can` flags.
- The wrong code (view code gating a write; a team's code missing so a read-only team can't open what
  the spec says it can).
- Maker-checker gaps: the maker can see or press approve; the KYB creator can approve; an agent can
  resolve suspense; the maker id taken from client input.
- Navigation showing a module the user can't open, or hiding one they can (X-02).

### Protected data

- A raw phone, account number or destination shown, logged, put in a URL or query string, or held in
  a view model; a phone search sent as GET.
- `*_hash`, `*_enc`, client secrets or credentials in a schema, view model, action result, log,
  toast, test fixture or mock seed (other than the one-time secret display).
- A one-time secret that can be shown again (kept in state after close, in a toast, in the URL).
- Real merchant or customer data in the seed, tests, screenshots or docs.

### Writes

- No idempotency key, a new key per retry of the same submission, or a key reused across different
  submissions → double posting or a swallowed write.
- An edit without the version it was based on; a stale-edit refusal auto-retried or ignored.
- A required reason missing or accepted blank after trim.
- A double click that sends twice (button not disabled while busy).
- `revalidatePath` missing, so the screen shows the old state after a write.

### Cross-service state

- A screen showing the end state (SUCCESS, ALLOCATED, live) right after an action whose result
  arrives by event; no pending state; no refresh when it lands (rule 4).
- A retry offered while a payout attempt is UNKNOWN, SUBMITTED or ACCEPTED (`uq_pa_one_live`).
- Editable copied identity fields on collection/payout screens (rule 3).

### Contract and mock fidelity

- A request using a route not in `API_ROUTE_TEMPLATES` or not in `docs/psp-api-contract.md`.
- Field names, casing, paging or error codes that differ from the contract; a response not parsed by
  a Zod schema; an unknown status crashing the parse instead of falling back to a neutral label.
- The mock accepting what the contract refuses (four-eyes, KYB creator, duplicates, stale edits,
  fractions), so mock-mode tests pass for code that fails live.
- A client-side filter or sort over one page standing in for a missing BFF filter.

### Server/client boundary

- `server-only` code, tokens or the session imported into a client component; secrets passed as
  props; Server Actions returning more than the `ActionResult` needs.
- Next.js 16 APIs used the way older versions worked (check `node_modules/next/dist/docs/`).

### Input trust

- Ids or the acting user taken from the body when the session or path should supply them.
- Action input not parsed with Zod; unbounded strings or arrays; `pageSize` not clamped.
- HTML from the API rendered with `dangerouslySetInnerHTML`; raw provider payloads rendered as
  anything but text in the JSON viewer.

## Pass 2: INFORMATIONAL

### UX and design system

- Hex colours or one-off styles instead of tokens and shared components; a new pattern that
  duplicates one in `components/ui` or `components/data-table`.
- Missing states (loading, empty, filtered-empty, error, pending, stale) from design-system.md.
- Tables: amounts not right-aligned or not tabular; identifiers not monospace/copyable; default sort
  not newest first; totals from one page.
- Copy: raw status codes on screen, vague buttons ("OK", "Submit"), errors without what to do or
  without the service code.
- Dangerous actions without a confirmation that restates the effect.
- Dashboard figures that don't link to their filtered list.
- Times without the EAT zone; date filters not converted to UTC.

### Accessibility

- Interactive elements not reachable or operable by keyboard; focus lost after a dialog closes.
- Icon buttons without `aria-label`; status conveyed by colour alone; inputs without labels.
- Contrast below AA on new tokens or combinations.

### Conventions

- Logic in a page or component that belongs in `api.ts` (mapping) or `actions.ts` (rules).
- A feature reaching into another feature's internals instead of a shared module.
- MERL code extended for a PSP need; drive-by refactors outside the spec.

### Performance

- `collectPages` on a transactional list; fetching the same data twice per render; N requests per row.
- Large client components where a server component would do; heavy libraries for a small need.

### Tests

- A rule in the spec with no test (Step 3b catches the critical ones).
- New tests that only check rendering, layout, copy or UI state: tests cover business logic only
  (decided 2026-11-11); those checks belong to psp-verify.
- Tests that pass whatever the code does: asserting only `success`, mocking the thing under test,
  checking a call happened but not its arguments.
- No test for refusal paths (no permission, maker, invalid money, stale edit).
- The PR doesn't say what the suite can't prove (live BFF, browser layout, timing).

### Docs and artefacts

- Contract, mock, navigation, demo accounts, README, `.env.example`, `sensitiveKey` not updated where
  the Ripple table says so. Spec status not `IMPLEMENTED — PR #n`.

### Readability

- Names that don't say what a thing is or does; dead or commented-out code; duplicated helpers;
  comments narrating history.

## Severity

| CRITICAL | INFORMATIONAL |
|---|---|
| Money moved, approved or shown wrongly; data exposed; access wrong; a state that misleads an operator — with a scenario you can state | Slower, harder to maintain, less clear or less pleasant, without a concrete failure |

## Suppressions: don't flag these

- Formatting that matches the surrounding code (Prettier decides).
- MERL legacy code the change doesn't touch.
- The mock BFF living in-process: decided; it must follow the contract, not be a separate server.
- No end-to-end test framework: decided for now; browser checks are psp-verify's job.
- Checks the BFF owns (audit rows, service rules) beyond how the portal shows their refusal.
