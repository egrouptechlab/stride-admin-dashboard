---
name: psp-review-pr
description: Use when reviewing a pull request or branch on the PSP back-office portal, whether a self-review before marking it ready or a peer review of a teammate's, or when asked to check a portal change for bugs, money-handling, permission, data-exposure, UX, accessibility or contract problems.
argument-hint: "<PR-number | issue-number | branch>"
effort: high
---

# Review a PSP portal pull request

Review a change the way a principal frontend engineer, a payments operations expert and a principal
product designer would, using `references/checklist.md`. Scope: correctness, money and data safety,
permissions, contract and mock fidelity, UX and accessibility, conventions, tests, and whether the code
does what the spec says. **REQUIRED BACKGROUND:** psp-platform (and its `design-system.md`).

> **GitHub account rule:** resolve `REPO` and `OWNER` and run the identity check in psp-platform →
> GitHub before any `gh` call. Every `gh` command carries `GH_TOKEN=$(gh auth token --user "$OWNER")`
> and `--repo "$REPO"`. Never a bare `gh`, never `gh auth switch`.

## Step 0: Find the PR and the mode

1. Resolve the target: a PR number → `gh pr view {n} --json
   number,title,headRefName,baseRefName,isDraft,author,url,body`; an issue number →
   `gh pr list --search "{N} in:body" --state open` and the branch `feature/{N}-*` / `fix/{N}-*`; a
   branch with no PR → review `git diff origin/development...<branch>` and post nothing.
2. Spec: `docs/analysis/issue-{N}.md` on the branch. None → review against the issue's acceptance
   criteria and the spec features it names, and say so.
3. **Ask the mode** (authorship decides): **self-review** (fix mechanical findings test-first; ask
   before anything risky) or **peer review** (report only; change nothing).

## Step 1: Get the change

```bash
git fetch origin
GH_TOKEN=… gh pr diff {n} --repo "$REPO"       # or git diff origin/development...HEAD
GH_TOKEN=… gh pr view {n} --comments --repo "$REPO"
```

Read every changed file in full where the diff hides context (the whole component and its action, not
three lines). Read the spec features it implements.

## Step 2: Load the checklist

Read `references/checklist.md`. If it can't be read, stop: a review without it isn't this review.

## Step 3: Two passes, three lenses

- **Pass 1, CRITICAL:** money, permissions and separation of duties, protected data, writes
  (idempotency, versions, cross-service states), contract and mock fidelity, server/client boundary.
- **Pass 2, INFORMATIONAL:** UX and design system, accessibility, conventions, performance, tests,
  docs.

| Lens | Asks |
|---|---|
| Principal frontend engineer | Will it behave with slow, failing, stale and concurrent data? Is it the simplest code that meets the rule? Does it respect Next.js 16 and the server/client split? |
| Payments operations | Could money move twice, move without approval, or be shown wrongly? Could the wrong person approve? Does every state tell the operator the truth? |
| Principal product designer | Can each role do the main task quickly and without error? Are states, copy and dangerous actions clear? Does it match the design system and stay accessible? |

Every finding: severity, `path:line`, what's wrong, a concrete failure scenario, the fix. Real issues
outside the checklist go under "Lens observations".

## Step 3b: Traceability (mechanical)

From the spec:
- each **Business Rule** → the test asserting it (file and test name). None → CRITICAL for rules
  about money, permissions or data exposure; INFORMATIONAL otherwise.
- each **BFF route** → `docs/psp-api-contract.md` section, `API_ROUTE_TEMPLATES` entry, mock handler.
- each **screen state** in Screens and States → where the code renders it.
- each **Ripple** row marked affected → the change is in the diff.

## Step 4: Fix first (self-review only)

| Finding | Action |
|---|---|
| Mechanical, local, behaviour-preserving (a missing permission check in an action, an unmasked field, a hex colour, a missing `aria-label`, a missing state, a missing test for a stated rule) | Fix it, test first where behaviour is involved |
| Changes behaviour, the contract, permissions, a shared component, or another team's screen | Ask, one question per finding, with your recommendation |
| User declines a CRITICAL fix | Record under Deferred → result `ISSUES DEFERRED` |
| User declines an INFORMATIONAL fix | Record under Skipped |

Peer review: fix nothing; everything goes under Suggested.

## Step 5: Green after fixes

`yarn lint && yarn typecheck && yarn test:run && yarn build`. Fix what you broke; never weaken a test.
Commit fixes (self-review) as small behaviour-describing commits, after asking once.

## Step 6: Report and post

1. Write the report from `references/report-template.md` to the scratchpad.
2. First line of every posted comment, exactly:
   `[psp-review-pr] Result: CLEAN | ISSUES FIXED | ISSUES DEFERRED | BLOCKED`
   (`ISSUES DEFERRED`: a CRITICAL remains; a peer review with any CRITICAL is this.)
3. **Ask once before posting**, then the summary on the PR (`gh pr comment {n} --body-file …`) and the
   full report on the issue (`gh issue comment {N} --body-file …`), both with the prefix. Peer review
   may use `gh pr review {n} --comment --body-file …`.
4. No real merchant or customer data, secrets or tokens in a comment.

## Step 7: Summary

Result, findings by severity (fixed / asked / deferred / suggested), traceability gaps, what the suite
doesn't prove, next: `/psp-verify {N}`.

## Rules

- A CRITICAL finding needs a failure scenario someone could reproduce; otherwise it's INFORMATIONAL.
- Don't flag what the checklist's suppressions exclude.
- Self-review never changes the contract, permissions or a shared component without an explicit yes.
- Posted comments start with the exact result line; `psp-sdlc` reads it.
