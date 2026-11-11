---
name: psp-log-issue
description: Use when someone describes a feature request, bug, change or idea for the PSP back-office portal in chat and it should become a GitHub issue, or asks to "log", "raise", "file" or "create an issue/ticket" for it.
argument-hint: "[the request, or nothing to use the conversation]"
---

# Log a PSP portal request as a GitHub issue

Turn a request from chat into one well-formed issue on the repo `origin` points to: clear enough that
`psp-analyze-issue` can design from it without going back to the requester.
**REQUIRED BACKGROUND:** psp-platform.

> **GitHub account rule:** resolve `REPO` and `OWNER` and run the identity check in psp-platform →
> GitHub before any `gh` call. Every `gh` command carries `GH_TOKEN=$(gh auth token --user "$OWNER")`
> and `--repo "$REPO"`. Never a bare `gh`, never `gh auth switch`.

The issue records **what and why**, never how. Design belongs to `psp-analyze-issue`.

## Step 0: GitHub access

Run the identity check. If it fails, stop before drafting: "`gh` has no working login for `$OWNER`.
Run `! gh auth login` and sign in as `$OWNER`, then ask again."

## Step 1: Understand the request

1. Restate it in two sentences: which team needs what, and why.
2. Classify: **feature** (a spec feature or part of one), **bug** (the spec or contract says X, the
   portal does Y), **change** (the spec or contract itself should change), **design** (look, layout,
   usability with no rule change), or **chore** (tooling, refactor, docs).
3. **One issue per independent outcome.** A whole spec feature (`PAY-03`) is usually one issue; a
   module (all of Payouts) is several. Propose the split and order, and log each.

## Step 2: Ground it (read-only, a few minutes)

- Find the spec feature IDs it touches (`ONB-05`, `X-04` …) and quote the rule lines that matter.
- Find where it lands: grep `src/features`, `src/app/(portal)`, `navigation.ts`, and
  `docs/psp-api-contract.md` for the screen, route and permission. Name them; don't design.
- For a bug: the spec/contract line it breaks and the code that breaks it, with steps on `yarn dev`.
- Duplicates: `GH_TOKEN=… gh issue list --repo "$REPO" --state all --search "<words>" --limit 10`.
  If one matches, show it and ask whether to comment there instead.
- Fill **affected** from `psp-platform/references/ripple-map.md`: BFF contract, other teams'
  screens, dashboards.

## Step 3: Ask what's missing

One `AskUserQuestion` (up to 4 questions), each with a recommended answer: which roles use it, the
outcome that counts as done, what's explicitly out, and any money or data-exposure concern. Skip what
the request or spec already settles. "Use your judgement" → record the assumption under Open questions.

Always raise, never assume: anything that **moves or posts money**, **who can see or approve**
(permissions, maker-checker), **unmasked data**, or **a figure finance reconciles**.

## Step 4: Draft

Fill `issue-template.md` from this directory:

- Acceptance criteria are observable (Given / When / Then), including who must **not** see or do it.
- Cite spec feature IDs and real paths found in Step 2; mark guesses as guesses.
- **No real data.** No real merchant names, phone or account numbers, receipts, KRA PINs or
  screenshots of live records. Invented examples only (`ACME`, `KES 12,500`, `••••• 4821`).
- Title: imperative, specific, under 70 characters ("Let payout approvers reject a batch with a comment").

Show the draft and ask: "Anything to change before I create it?" Loop until confirmed.

## Step 5: Labels and create

Map the type to a default label (feature/change/design → `enhancement`, bug → `bug`, docs →
`documentation`); check `gh label list`; ask before creating any (e.g. a team label). Create only after
Step 4's confirmation, body from a scratchpad file:

```bash
GH_TOKEN=$(gh auth token --user "$OWNER") gh issue create --repo "$REPO" \
  --title "<title>" --body-file <scratchpad>/issue.md --label "<labels>"
```

## Step 6: Report

Issue URL and number, labels, split-off issues still to log, and next: `/psp-analyze-issue <number>`
(or `/psp-sdlc <number>`).

## Common mistakes

| Mistake | Instead |
|---|---|
| Components, routes and state in the issue | The outcome; design is analysis |
| "Build Payouts" as one issue | One spec feature or screen per issue |
| "Works well", "looks nice" | Given / When / Then a reviewer can check on screen |
| A real merchant as the example | Invented data |
| Creating before the user saw the draft | Draft → confirm → create |
