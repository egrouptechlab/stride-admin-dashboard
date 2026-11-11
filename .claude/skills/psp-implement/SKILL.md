---
name: psp-implement
description: Use when implementing, continuing or finishing work on the PSP back-office portal, either a GitHub issue that has a spec (docs/analysis/issue-{N}.md) or a whole area from a module brief (00-foundation, 01-onboarding, 02-collections, 03-payouts, 04-finance, 05-merchant-portal), including "build" or "execute" a spec feature like PAY-03.
argument-hint: "<issue-number | module brief, e.g. 03-payouts | feature id, e.g. PAY-03>"
effort: xhigh
---

# Implement a PSP portal change (tests first → draft PR)

Turn an approved spec or module brief into working screens: failing tests first, then the code, then a
green gate, then a draft PR into `development`. You are the principal frontend engineer, the product
designer and the payments domain expert at once: say so when a choice could move money twice, let a
maker approve their own work, show an unmasked number, compute a fee in the browser or leave a user
unsure what state a payment is in.
**REQUIRED BACKGROUND:** psp-platform. Read `references/architecture.md`,
`references/design-system.md` and `references/testing.md` before writing code; `references/domain.md`
for the feature's area.

> **GitHub account rule:** resolve `REPO` and `OWNER` and run the identity check in psp-platform →
> GitHub before any `gh` call. Every `gh` command carries `GH_TOKEN=$(gh auth token --user "$OWNER")`
> and `--repo "$REPO"`. Never a bare `gh`, never `gh auth switch`.

## Step 0: What to build

| Argument | Source of the work |
|---|---|
| An issue number | `docs/analysis/issue-{N}.md` on `feature/{N}-*` (or `fix/{N}-*`) |
| A brief name | `modules/<NN>-<name>.md` next to this file |
| A feature id (`PAY-03`) | Its brief's section plus the spec's feature section; confirm scope with the user first |

- Issue with no spec → stop: "No spec for #N. Run `/psp-analyze-issue N` first."
- Spec says `IMPLEMENTED` → ask whether to continue on the existing branch.
- **`00-foundation` not done** (no `docs/psp-api-contract.md`, no `psp.*` grants in the mock, no
  `formatMoney`) and the work is a feature → stop and offer to do the needed foundation part first.
- A route the feature needs isn't in the contract → draft it into `docs/psp-api-contract.md` and get
  it approved before coding against it.

## Step 1: Get on the branch

```bash
git fetch origin
git switch feature/{N}-…            # or: git switch -c feature/<brief> origin/development
git pull --ff-only                   # if it has an upstream
git log --oneline origin/development..HEAD
```

Never work on `development` or `main`. If `origin/development` moved on, ask before merging it in.
Resuming: read the spec, `git log` and the PR to see what's done; continue from the first unfinished
step.

## Step 2: Plan in the conversation

From the spec or brief and the code you'll touch:

- files to add or change, and why; shared components to reuse or add;
- contract routes (existing / new), `transport.ts` entries, mock routes and seed;
- the test that proves each rule (R1, R2 …), each permission, each state;
- anything the spec leaves open.

Ask about real gaps before coding, quoting the spec. Don't ask what the sources settle. Read the
Next.js guide in `node_modules/next/dist/docs/` for any framework API you're about to use.

## Step 3: Tests first (red) — business logic only

Test rules, not rendering (`psp-platform/references/testing.md`):

1. **Pure rules:** parsers, formatters, derivations, checks (Damm, money, EAT↔UTC, stage, workspace
   and menu resolution from grants).
2. **Actions:** permission refusal (403 before any API call), input rules (422 on the field: whole
   money, required reasons, formats like `^[A-Z][A-Z0-9]{2,7}$`), the BFF's refusal passed through
   with its code, idempotency key sent, version sent.
3. **API mapping that carries a rule:** masked fields stay masked, money stays exact, request shape
   where a rule depends on it (phone in the body).
4. **Mock BFF:** each refusal the screen relies on (four-eyes, KYB creator, stale edit, duplicate,
   idempotent replay).
5. No component rendering or state tests; `psp-verify` covers what each role sees in the browser.
6. Run them: `yarn test:run <paths>`. **Each must fail for the reason the change fixes.** Show the
   failure summary.

## Step 4: Code (green), in working steps

In this order, running the relevant tests after each:

1. **Contract and routes:** `docs/psp-api-contract.md`, `API_ROUTE_TEMPLATES`.
2. **Mock BFF:** seed records (invented, already masked), route handlers, refusals.
3. **Schemas and model:** Zod response and input schemas; view models; status `{label, tone}` maps.
4. **API:** `createXApi` + bound `xApi`.
5. **Actions:** session → permission → parse → api → `apiActionResult` → `revalidatePath`.
6. **Screens:** page (session, `notFound()` on missing permission, server read, `AlertBanner` on
   failure) → components from the design system → every state.
7. **Navigation:** menu item with its permissions; badges if the spec asks.

Keep the diff to the spec. No drive-by refactors or MERL clean-ups; raise them instead.

## Step 5: Look at it

Start `yarn dev` (mock mode) and open the screens as the spec's roles (one with the code, one
without, and the maker for approvals): the main task by keyboard, every state you can reach, 1440 px
and phone width. Fix what looks wrong against `design-system.md` before moving on. This is a sanity
pass; `psp-verify` is the proof.

## Step 6: Move the artefacts with the code

From the spec's Ripple table, in the same branch: contract, demo accounts in README and the login
hint, `.env.example`, `sensitiveKey`, tokens and their test, `project-structure.md` for a new module.

## Step 7: Green gate

```bash
yarn lint && yarn typecheck && yarn test:run && yarn build
```

Fix every failure; never weaken, skip or delete a test. A failure already on `development` and
unrelated → show it and ask. Run `yarn format` on the files you changed.

Then read your own diff (`git diff origin/development...HEAD`) once for: a page without its permission
check, an action without one, a float on money, a computed fee, an unmasked field, a secret in a view
model, a missing idempotency key or version, a missing state, a hex colour, a log line with personal
data, dead code.

## Step 8: Commit, push, draft PR

1. **Ask before the first commit** of this run; one approval covers this run's commits. Small
   commits, imperative sentences describing behaviour ("Let payout approvers reject a batch"). Stage
   explicit paths; never `git add -A`.
2. **Never mention Claude or Anthropic** in commits, PR titles or bodies.
3. Update the spec's status line to `**Status:** IMPLEMENTED — PR #<n>` once the PR exists; commit it.
4. **Ask before pushing and opening the PR**, then:
   ```bash
   git push -u origin HEAD
   GH_TOKEN=$(gh auth token --user "$OWNER") gh pr create --repo "$REPO" \
     --draft --base development --title "<what changes>" --body-file <scratchpad>/pr.md
   ```
   Body from `pr-template.md` in this directory, with before/after screenshots described or attached
   by the user (never screenshots of real data).

## Step 9: Report

What was built; each rule, permission and state with its test; decisions and why; open questions;
gate output (one line on success, real output on failure); **not proven by the suite** (live BFF,
real-browser layout and accessibility, cross-service timing) → `/psp-verify {N}`; BFF routes still
missing; next: `/psp-review-pr {N}`.

## Raise these, don't decide them alone

Which role holds a permission; new statuses or values the services don't send; computing anything the
spec says the service calculates; showing any unmasked or decrypted value; new BFF routes beyond the
spec; brand colours and the logo; anything the brief lists under *Raise these*.

## Red flags: stop and correct

| Thought | Reality |
|---|---|
| "I'll hide the button, that's enough" | The action and the page check too; the BFF refuses anyway |
| "`Number(amount)` is fine for display" | Amounts can exceed 2^53 and decimals creep in; format the string |
| "I can work out the fee here for the preview" | The service calculates fees (rule 6); show its preview |
| "I'll show SUCCESS straight away" | Cross-service results arrive later; show the pending state |
| "Load all pages and filter in the browser" | Transactional lists are server-paged and filtered |
| "The mock can accept it; the BFF will check" | The mock follows the contract, refusals included |
| "Test after, it's just UI" | Write it first and watch it fail |
