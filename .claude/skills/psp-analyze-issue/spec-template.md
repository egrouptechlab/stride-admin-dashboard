# #{N}: {Issue title}

**Status:** DRAFT
**Issue:** {issue URL}
**Branch:** `feature/{N}-{slug}`
**Type:** feature | bug | change | design | chore
**Teams:** {list}
**Spec features:** {e.g. PAY-03, X-07}

<!-- Status moves to "IMPLEMENTED — PR #{number}" when psp-implement opens the PR.
     The headings below are a fixed contract: psp-implement, psp-review-pr, psp-verify and psp-sdlc
     find content by their exact text. Fill them; never rename, reorder or remove one.
     Write "N/A because …" where a section doesn't apply. -->

## Summary

<!-- Two or three sentences: what changes for which team, and why. -->

## Scope

**In:**
-

**Out:**
-

**Backward compatibility:** <!-- for other teams' screens, the BFF contract, bookmarked URLs -->

## Current Behaviour

<!-- From the code just read, with path:line. For a bug: the spec/contract line and the code line
that disagree, and steps to reproduce. -->

## Expected Behaviour

<!-- Observable behaviour after the change. Mirrors the issue's acceptance criteria. -->

## Design

### Placement

<!-- Module folder, page routes, workspace and menu entry, shared components touched. -->

### Screens and States

<!-- Per screen: purpose, who, layout, columns/fields, filters and default sort, actions and gating,
links, and each state (loading, empty, filtered-empty, error, forbidden, pending, stale).
ASCII wireframe for every new screen. Confirmation copy for dangerous actions, verbatim. -->

### BFF Contract

<!-- Each route: method, path, permission, request fields (type, required, rules), response shape,
status codes and error codes the UI handles. Mark each EXISTS (contract §) or NEW. -->

### Mock BFF

<!-- Routes, refusals and seed records the mock needs so mock mode behaves like the contract. -->

### Business Rules

| # | Rule (one testable sentence) | Enforced in (action / api / component / mock / BFF only) |
|---|---|---|
| R1 | | |

### Permissions

<!-- Code per page and action; read-only teams; what a user without it sees (notFound / no button /
403 message); separation of duties and how the UI handles it. -->

### Writes, Audit and Logging

<!-- Idempotency key, version sent, required reasons, the BFF's audit action/entity names, error
codes shown, server log fields (and sensitiveKey additions). -->

### Files to Add or Change

| File | Change |
|---|---|
| | |

## Money and Data Protection

<!-- Amount types end to end, currency display, fees/limits from the service, masked fields, secrets,
phone search transport. Each with how it's ensured. "None found" only after checking each. -->

## Ripple

| Item | Affected? | What changes / why not |
|---|---|---|
| Portal BFF | | |
| Other teams' screens | | |
| `docs/psp-api-contract.md` | | |
| `transport.ts` routes | | |
| Mock BFF (seed, routes) | | |
| Navigation and workspaces | | |
| Permission codes and demo accounts | | |
| Logger `sensitiveKey` | | |
| `lib/format.ts` | | |
| Tokens (`globals.css`) | | |
| Shared components | | |
| Dashboards and History tabs | | |
| README / project-structure / `.env.example` | | |

**Release order:** <!-- contract, portal on mock, BFF on dev, live routes, production -->

## Test Plan

### Business Logic Tests

<!-- Rules only: money, permissions, separation of duties, validation, rule-carrying mapping, mock
refusals. No rendering or UI-state tests; those are Browser Checks below. -->

| Test (behaviour) | File | Covers |
|---|---|---|
| | | R1 |

### Permission Tests

<!-- Per page/action: holder can, non-holder gets 403 / notFound / no button; maker sees no approve. -->

### Browser Checks

<!-- What the Vitest suite can't prove (real browser layout, contrast, focus, responsive, Next.js
runtime, live BFF) and how psp-verify checks each: role, URL, steps, what to see. -->

## Verification Signature

<!-- What psp-verify must observe to call the change proven. One row per signal. -->

| # | Signal | Where (role · URL · steps, or test/command) | Expected |
|---|---|---|---|
| V1 | | | |

## Open Questions

<!-- Unanswered items, assumptions (marked "assumed"), BFF routes not yet built. -->

## Links

- Issue:
- Spec sections:
- Contract sections:
- Related issues / PRs:
