---
name: psp-verify
description: Use when a PSP back-office portal change needs proof that it works in a real browser on the running app (after implementation or review, before marking a PR ready), or when asked to verify, smoke-test, click through or check a branch's screens per role.
argument-hint: "<issue-number | PR-number> [--live <non-production BFF base URL>]"
model: sonnet
effort: medium
---

# Verify a PSP portal change in the browser

Prove the change works where Vitest can't reach: the real Next.js 16 runtime, real browser layout,
focus and contrast, each role's view, and (optionally) a live non-production BFF. Mechanical work:
gate, start, drive the screens as each role, match against the spec's Verification Signature, report.
**REQUIRED BACKGROUND:** psp-platform (`references/testing.md` → Running in the browser,
`references/design-system.md`). Load the `claude-in-chrome` skill before the first browser step.

> **GitHub account rule:** resolve `REPO` and `OWNER` and run the identity check in psp-platform →
> GitHub before any `gh` call. Every `gh` command carries `GH_TOKEN=$(gh auth token --user "$OWNER")`
> and `--repo "$REPO"`. Never a bare `gh`, never `gh auth switch`.

## Step 0: Prerequisites

Check all, report every missing one at once, and stop with `BLOCKED` if any is missing:

| Need | Check |
|---|---|
| On the change's branch | `git branch --show-current` matches `feature/{N}-*` / `fix/{N}-*` or the PR head |
| The spec | `docs/analysis/issue-{N}.md` with a `## Verification Signature` table |
| Node 22 and Yarn 1 | `node --version`, `yarn --version`; `yarn install --frozen-lockfile` done |
| A browser | the Claude in Chrome tools respond (`tabs_context_mcp`) |
| GitHub access (for posting) | the identity check |

No spec: verify against the issue's acceptance criteria and say so in the report.

## Step 1: The data must not be production (hard gate)

- Default is **mock mode**: `.env.local` with `PORTAL_API_MODE=mock` (copy `.env.example`). Continue.
- `--live <url>` or an existing `.env.local` in `live`/`hybrid` mode: the BFF host must be local or one
  the user names as non-production **in this run**. Anything that looks like production, or no
  answer → stop and fall back to mock mode. Never verify against production data, whatever the
  reason given. Never perform money-moving or approval actions on a shared environment without the
  user's yes for that action.

## Step 2: Gate

```bash
yarn lint && yarn typecheck && yarn test:run && yarn build
```

Failure → `ISSUES FOUND` with the failing step and output; stop.

## Step 3: Start the app

Run `yarn dev` in the background, logging to `.next/verify-app.log` (already git-ignored), and wait until
`curl -s -o /dev/null -w '%{http_code}' localhost:3000/login` returns `200` (give up after 2 minutes).
A failed start is `ISSUES FOUND` with the log's first error. Restarting resets the mock data.

## Step 4: Drive the screens, role by role

Open a **new tab** (never reuse the user's tabs). Record a GIF for the main task
(`gif_creator`, named `verify-{N}-<task>.gif`). For each row of the Verification Signature and each
Browser Check in the spec:

1. Sign in as the row's role (demo accounts: README → Demo accounts, or the login page in mock mode).
2. Do the steps; observe what the row expects.
3. For every changed screen also check, once:
   - **Permission:** a role without the code gets "Page not found" and no menu entry; a read-only team
     sees no action buttons; the maker sees no approve.
   - **States:** empty, filtered-empty, error (where the mock can produce it), pending, stale.
   - **Money and data:** amounts as `KES 12,500`; only masked numbers; no secret after its one-time
     dialog closes; nothing sensitive in the URL.
   - **Keyboard:** the main task by keyboard alone; focus visible; focus returns after dialogs.
   - **Layout:** 1440 px and 390 px wide (`resize_window`): no horizontal page scroll, nothing cut off.
   - **Console:** `read_console_messages` with pattern `error|warn` — no errors, no hydration warnings.
4. Avoid native browser dialogs (`alert`/`confirm`); if one opens, ask the user to dismiss it.
5. After 2–3 failed attempts at a browser step, stop and ask rather than loop.

## Step 5: Match against the Verification Signature

Each row: **OBSERVED** (seen as expected), **WRONG** (seen, different) or **ABSENT** (couldn't be
exercised). Also scan the app log for errors and for any phone number, account number, secret or token
(a data-exposure finding).

| Result | When |
|---|---|
| `CLEAN` | Gate green, app started, every signature row OBSERVED, permission/state/keyboard/layout/console checks pass, no exposure |
| `INCONCLUSIVE` | Nothing wrong, but a row is ABSENT (e.g. needs a live BFF route not built yet). **Not a pass** |
| `ISSUES FOUND` | Any WRONG row, gate failure, failed start, console error, layout break, keyboard trap or exposure |
| `BLOCKED` | A prerequisite or the data gate stopped the run |

A failure on a screen this change doesn't touch: check it on `origin/development`; failing there too →
note it as pre-existing.

## Step 6: Stop and report

1. Stop the dev server; close the tabs you opened.
2. Fill `report-template.md` into the scratchpad.
3. **Ask once before posting**, then the summary on the PR and the full report on the issue, first line
   exactly `[psp-verify] Overall result: {RESULT}`:
   ```bash
   GH_TOKEN=$(gh auth token --user "$OWNER") gh pr comment {n} --repo "$REPO" --body-file <scratchpad>/verify-summary.md
   GH_TOKEN=$(gh auth token --user "$OWNER") gh issue comment {N} --repo "$REPO" --body-file <scratchpad>/verify.md
   ```
4. Comments carry demo data only: no real merchant data, secrets or tokens. GIFs and screenshots from
   mock mode only.

## Step 7: Summary

Result, each signature row's status, failures with role, URL, step and what was seen, and next:
`CLEAN` → ready for `gh pr ready` (psp-sdlc offers it); `INCONCLUSIVE` → the ABSENT rows and what
would exercise them; `ISSUES FOUND` → back to `/psp-implement {N}`.

## Rules

- Never verify against production data.
- `INCONCLUSIVE` is never reported as a pass.
- Don't edit code here. A fix goes back through psp-implement, then review and verify again.
