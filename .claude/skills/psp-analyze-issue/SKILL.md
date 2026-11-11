---
name: psp-analyze-issue
description: Use when a GitHub issue for the PSP back-office portal needs a technical and UX spec before coding, when grooming or estimating an issue, or when asked to analyse an issue by number or URL.
argument-hint: "<issue-number-or-URL> [--force]"
effort: high
---

# Analyse a PSP portal issue into a spec

Turn a GitHub issue into a spec good enough that implementation, review and verification need nothing
else: the screens and their states, the BFF contract they need, the rules and the tests. You are the
principal frontend engineer and the product designer at once. Interactive: ask when a fact is missing;
never guess a rule, a permission, a BFF field or a file path.
**REQUIRED BACKGROUND:** psp-platform (read `references/architecture.md`, `references/domain.md`,
`references/design-system.md` and `references/ripple-map.md` before designing).

> **GitHub account rule:** resolve `REPO` and `OWNER` and run the identity check in psp-platform →
> GitHub before any `gh` call. Every `gh` command carries `GH_TOKEN=$(gh auth token --user "$OWNER")`
> and `--repo "$REPO"`. Never a bare `gh`, never `gh auth switch`.

**The spec** is `docs/analysis/issue-{N}.md`, committed on the issue's branch. `psp-implement`,
`psp-review-pr`, `psp-verify` and `psp-sdlc` all read it.

## Step 0: Input and existing work (no network yet)

1. Accept `123`, `#123` or an issue URL; take `N`. Note `--force`.
2. `git fetch origin --quiet`; `git branch -a --list "*/{N}-*"` (glob, so `#12` doesn't match `#123`;
   strip `remotes/origin/`, dedupe). A branch with `docs/analysis/issue-{N}.md` and no `--force` → stop:
   > The spec for #N already exists on `<branch>`. Re-run with `--force` to redo it, or edit it there.

## Step 1: Fetch the issue

```bash
GH_TOKEN=$(gh auth token --user "$OWNER") gh issue view {N} --repo "$REPO" \
  --json number,title,body,labels,state,comments,url
```

Access error → stop and ask for `! gh auth login`. Not found → say so. Closed → ask whether to
continue. Thin issue → offer to improve it with `psp-log-issue`'s template, or carry the gaps into
Step 4.

## Step 2: Current behaviour, from the code

1. Read the spec features the issue names, end to end, including X-01…X-07 and implementation rules
   1–16 that apply. Read the SQL tables behind them (columns, enums, unique keys, checks).
2. Read the contract sections in `docs/psp-api-contract.md` (or note that the routes don't exist yet).
3. Find the code: page → feature `api.ts`/`schemas.ts`/`actions.ts`/components → `transport.ts`
   route → mock BFF route → navigation entry → tests. Note MERL legacy code in the way.
4. Describe current behaviour **only from what you read**, citing `path:line`. A bug needs the spec or
   contract line and the code line that disagree.

## Step 3: Design

The simplest design that fits the conventions and the design system. Decide and record:

- **Placement:** module and folder; page routes under `app/(portal)/…`; workspace and menu entry.
- **Screens and UX:** for each screen — purpose, who sees it, layout (page anatomy), columns or
  fields, filters and default sort, actions and their gating, empty/loading/error/pending/stale states,
  confirmation copy for dangerous actions, links to related records. An ASCII wireframe per new
  screen. Reuse named components from `components/ui` and `components/data-table`; a new shared
  pattern is called out as such.
- **BFF contract:** each route — method, path, permission, query/body fields (types, money as
  integer/decimal string), response shape, status codes and error codes the UI handles. Mark each
  **exists** (cite the contract) or **new** (goes into `docs/psp-api-contract.md`).
- **Mock BFF:** routes, refusals and seed records needed so mock mode behaves like the contract.
- **Rules:** each as one testable sentence, with the layer that enforces it in the portal (action
  input, api mapping, component visibility, mock refusal). Rules only the BFF enforces are listed as
  "BFF" and get a UI handling row (how the refusal shows).
- **Ripple:** every row of `ripple-map.md`, affected or not, with why.

## Step 4: Clarify

Collect every open point, then one `AskUserQuestion` round (up to 4 questions; a numbered list in one
question when there are more). Each: the passage it comes from, the question, and a recommended answer
with its reason. Afterwards restate the answers in one "Here's what I'll use" block.

**Work this checklist in full. Each item is answered in the spec or marked "N/A because …":**

1. **Who:** the `psp.*` code for each page and action; read-only teams; what a user without it sees.
2. **Separation of duties:** maker-checker, KYB creator ≠ approver, agent vs supervisor; how the UI
   hides it and how the refusal reads.
3. **Money:** amounts as whole numbers end to end; currency shown; fees/limits/routes only from the
   service; totals from the BFF, not summed on one page.
4. **Protected data:** only `*_masked` values; no `*_hash`/`*_enc`/secrets; phone search in a body;
   one-time secret display.
5. **Writes:** idempotency key, version for stale edits, required reasons, audit action name.
6. **Cross-service timing:** in-between states and how the screen refreshes.
7. **Lists:** server paging, filters on indexed columns, newest first, EAT date filters.
8. **States:** loading, empty, error, forbidden, pending, stale, on every new screen.
9. **Accessibility and responsive:** keyboard path for the main task, labels, phone-width view.
10. **Contract:** which routes are new; what mock mode must do until the BFF ships them.

**Ask** whenever a cell would otherwise need "probably", "TBD" or "likely". Assume only cosmetic
choices with an obvious convention, and list them under Open questions as assumed.

## Step 5: Draft the spec

Fill `spec-template.md` from this directory. **Its headings are a fixed contract** four skills search
by exact text: fill them, never rename, reorder or drop one. Cite real paths. Describe tests; don't
write them. Show the full draft and loop on edits until the user confirms the content.

## Step 6: Branch, save, commit

1. `git fetch origin && git switch -c feature/{N}-{slug} origin/development` (`fix/{N}-…` for a bug;
   with `--force` on an existing branch, switch to it).
2. Write `docs/analysis/issue-{N}.md`.
3. **Ask before committing** (content approval isn't commit approval):
   > Commit the spec on `feature/{N}-…` (not pushed)?
   Yes → `git add docs/analysis/issue-{N}.md && git commit -m "Add the analysis spec for #{N}"`.

## Step 7: Optional issue comment

Ask once: "Post a short comment on #N with the design summary and open questions?" Only on yes,
`gh issue comment {N} --body-file <scratchpad>/comment.md` with the prefix. No real data.

## Step 8: Summary

Issue, branch, spec saved and committed (sha) or not, decisions and answers, **unresolved decisions
that may bite later**, BFF routes still to be built, and next: `/psp-implement {N}`.

## Rules

- Every claim in Current Behaviour and Design points at a real file, spec section or contract section.
- The checklist is a floor; an item left unconsidered is a defect.
- Ripple has a row for every item in `ripple-map.md`.
- Specs carry no real merchant or customer data.
