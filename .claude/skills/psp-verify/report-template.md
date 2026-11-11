[psp-verify] Overall result: {CLEAN | INCONCLUSIVE | ISSUES FOUND | BLOCKED}

# Verification: #{N} {title} (PR #{n})

**Commit:** {sha} · **Mode:** mock | hybrid ({live routes}) | live ({non-production host}) · **Spec:** `docs/analysis/issue-{N}.md` | none

{One or two sentences: what was proven, and what wasn't.}

## Verification Signature

| # | Signal | Role | Status | Evidence |
|---|---|---|---|---|
| V1 | {from the spec} | {role} | OBSERVED / WRONG / ABSENT | {URL, steps, what was seen; GIF name} |

## Screen checks

| Screen | Permission | States | Money and data | Keyboard | 1440 / 390 px | Console |
|---|---|---|---|---|---|---|
| {route} | ✅/❌ | ✅/❌ {missing} | ✅/❌ | ✅/❌ | ✅/❌ | ✅/❌ |

## Gates

| Gate | Result |
|---|---|
| `yarn lint` | |
| `yarn typecheck` | |
| `yarn test:run` | |
| `yarn build` | |
| App start | |
| App log: errors / exposure | |

## Failures

| Where (role · URL · step) | Expected | Got | This change or pre-existing? |
|---|---|---|---|

## Not exercised

{ABSENT rows and what would exercise them. "None" if none.}

## Artefacts

GIFs: {names} (mock data only). `.next/verify-app.log` (local only; not attached).
