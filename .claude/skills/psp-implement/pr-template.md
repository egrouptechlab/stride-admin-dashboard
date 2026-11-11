## What changes

<!-- Two or three sentences in plain words: what which team can now do or see. -->

Closes #{N} · Spec: `docs/analysis/issue-{N}.md` · Features: {PAY-03, …}

## How

<!-- Bullets: screens, actions, contract routes, mock behaviour. Point at the main files. -->

## Screens

<!-- One line per screen and state. Screenshots from mock mode only (invented data). -->

## Ripple

| Item | Change |
|---|---|
| Portal BFF | |
| Contract | |
| Mock BFF | |
| Navigation / permissions | |
| Other teams' screens | |
| Dashboards / History | |

## Before deploying

<!-- BFF routes that must be live first; new env variables; PORTAL_API_LIVE_ROUTES changes.
"Nothing" if none. -->

## Tests

- `yarn lint && yarn typecheck && yarn test:run && yarn build`: {passed / output}
- New tests: {files}
- **Not proven by the suite:** {live BFF contract, browser layout/accessibility, cross-service
  timing, whichever apply}; checked by psp-verify.
