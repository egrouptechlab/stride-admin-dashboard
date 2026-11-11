[psp-review-pr] Result: {CLEAN | ISSUES FIXED | ISSUES DEFERRED | BLOCKED}

# Review: #{N} {title} (PR #{n})

**Mode:** self-review | peer review · **Reviewed:** {commit sha} · **Spec:** `docs/analysis/issue-{N}.md` | none · **Features:** {ids}

{One or two sentences: overall judgement and the most important thing to know.}

## Traceability

| Spec item | Evidence | Status |
|---|---|---|
| R1 {rule} | `{file} › {test name}` | ✅ / ❌ no test |
| `{METHOD} {route}` | contract § · `API_ROUTE_TEMPLATES` · mock handler | ✅ / ❌ {missing} |
| State: {screen} {state} | `{file:line}` | ✅ / ❌ |
| Ripple: {item} | {where in the diff} | ✅ / ❌ |

## Findings

### Fixed

| Sev | Where | Problem → fix | Commit |
|---|---|---|---|

### Suggested (peer review, not applied)

| Sev | Where | Problem | Failure scenario | Suggested fix |
|---|---|---|---|---|

### Deferred (CRITICAL the author chose not to fix)

| Where | Problem | Failure scenario | Why deferred |
|---|---|---|---|

### Skipped (INFORMATIONAL)

| Where | Problem | Reason |
|---|---|---|

## Lens observations

{By lens: frontend engineering, payments operations, product design. "None" if none.}

## Not proven by the suite

{Live BFF contract, browser layout and accessibility, cross-service timing — whichever apply.
psp-verify checks these.}

## Gates

- `yarn lint && yarn typecheck && yarn test:run && yarn build`: {passed | failed: summary}
