---
name: psp-sdlc
description: Runs the full PSP portal issue pipeline (log, analyse, implement, review, verify) for one GitHub issue or chat request, detecting finished phases and pausing between phases.
argument-hint: "<issue-number | \"request text\"> [--from log|analyze|implement|review|verify]"
disable-model-invocation: true
model: sonnet
effort: low
---

# PSP pipeline: log → analyse → implement → review → verify

Control flow only. Each phase runs its own skill in full, with all its own questions and gates. This
skill adds: finding where to start, a pause between phases, and looping back when a phase finds a
confirmed problem. The sub-skills set their own model and effort.

> **GitHub account rule:** resolve `REPO` and `OWNER` and run the identity check in psp-platform →
> GitHub before any `gh` call. Every `gh` command carries `GH_TOKEN=$(gh auth token --user "$OWNER")`
> and `--repo "$REPO"`. Never a bare `gh`, never `gh auth switch`.

| Phase | Skill | Done when |
|---|---|---|
| Log | `psp-log-issue` | An issue number exists |
| Analyse | `psp-analyze-issue` | `docs/analysis/issue-{N}.md` is committed on `feature/{N}-*` / `fix/{N}-*` |
| Implement | `psp-implement` | The spec says `**Status:** IMPLEMENTED — PR #n` and the PR exists |
| Review | `psp-review-pr` | The latest `[psp-review-pr] Result:` comment isn't `BLOCKED` |
| Verify | `psp-verify` | The latest `[psp-verify] Overall result:` comment is neither `BLOCKED` nor `INCONCLUSIVE` |

## Step 0: Where to start

`--from <phase>` → start there. Otherwise:

1. The argument is text, not a number → **Log**.
2. `git fetch origin`; `git branch -a --list "*/{N}-*"` (glob; strip `remotes/origin/`, dedupe). No
   branch with the spec → **Analyse**.
3. Spec `DRAFT`, or no PR (`gh pr list --head <branch> --state all`) → **Implement**.
4. PR comments newest first:
   `gh pr view {n} --json comments --jq '.comments | sort_by(.createdAt) | reverse | .[].body'`.
   The first body starting with each marker is that phase's state. No review marker, or `BLOCKED` →
   **Review**.
5. No verify marker, or `BLOCKED`/`INCONCLUSIVE` → **Verify**.
6. All done → say so and ask whether to re-run a phase or stop.

Presence isn't completion: read the status line or marker every time; never trust memory.

## Steps 1–5: Run each phase

Invoke the phase's skill with the issue number. When it finishes, show its summary and ask:

> {Phase} done ({result}). Continue to {next}?

Options: continue / stop here / redo this phase.

- A sub-skill's hard stop (no access, spec exists, data gate) → show its message and ask: fix and
  retry, skip the phase, or stop. Never bypass it.
- **Review:** `CLEAN` / `ISSUES FIXED` → Verify; `ISSUES DEFERRED` → **loop back**; `BLOCKED` → ask.
- **Verify:** `CLEAN` → finish; `ISSUES FOUND` → **loop back**; `INCONCLUSIVE` → ask: re-run with
  what would exercise the ABSENT rows, stop as unverified, or loop back; `BLOCKED` → finish.

## Loop back

> {Phase} found a confirmed problem: {one line}. Go back to `psp-implement` to fix it, then review and
> verify again, or stop here?

Loop back → `psp-implement {N}` on the existing branch, then **always both** Review and Verify again.

## Finish

Report the issue, phases run (skipped as done, looped back), links to the issue, spec and PR, and:

| Result | Meaning |
|---|---|
| `CLEAN` | Verify observed every signature row; review left no CRITICAL |
| `INCONCLUSIVE` | Part of the change wasn't observed. Not a pass |
| `ISSUES FOUND` | A confirmed problem remains |
| `BLOCKED` | A phase couldn't complete |
| `STOPPED EARLY AT {phase}` | The user stopped at a pause |

**Only `CLEAN` may offer `gh pr ready {n}`.** Then ask once whether to mark the PR ready and whether
to post a closing summary on the issue. Do either only on an explicit yes.

## Rules

- Never skip a sub-skill's gates or questions.
- Pause at every phase boundary; don't run phases in a background agent.
- A loop back always re-runs both Review and Verify.
- `INCONCLUSIVE` never counts as done.
