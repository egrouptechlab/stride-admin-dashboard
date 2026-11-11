# Ripple map: what a portal change affects

Every spec and every review fills in the **Ripple** table: one row per item below, each marked
*affected* (with what must change) or *not affected* (with why).

## Outside this repo

| Dependency | What breaks it / what it needs | Rule |
|---|---|---|
| **Portal BFF** (separate service) | A screen needing a route, field, filter, sort, total or refusal code the BFF doesn't serve yet | Write it into `docs/psp-api-contract.md` in the same PR and raise it with the BFF team. Until it ships, the screen runs on the mock (hybrid mode for the routes that are live). Never work around a missing BFF field in the browser |
| **Owning services** (identity, collection, payout, ledger) | Nothing directly: the portal reaches them only through the BFF | If a design needs a service change (a new status, a new preview), it goes to the BFF contract as an open question, not into the portal |
| **Other teams' screens** | A shared component, status map, formatter or navigation change | Check every workspace that uses it; read-only views of another team's data count |

## Artefacts in this repo

| Artefact | Changes when |
|---|---|
| `docs/psp-api-contract.md` | Any BFF route, payload, filter, status code or error code the portal starts using or stops using |
| `src/lib/api/transport.ts` (`API_ROUTE_TEMPLATES`) | Any new BFF route |
| `src/lib/mock-api/` (seed, `routes/`, `resources/`) | Any new or changed route, refusal or seed record the screen relies on |
| `src/components/portal/navigation.ts`, `workspaces.ts` | A new page, a permission change on a page, a new badge count |
| Permission codes and demo accounts (mock seed, README demo table, login page hint) | A new `psp.*` code, or a change to which role holds one (the spec decides; ask before changing it) |
| `src/lib/api/logger.ts` (`sensitiveKey`) | A new field holding a phone, account number, destination, secret or amount |
| `src/lib/format.ts` | A new display rule for money, time or identifiers |
| `src/app/globals.css` + `src/test/design-tokens.test.ts` | A new token or colour |
| `src/components/ui`, `src/components/data-table` | A new shared pattern (add once, with a test) |
| `README.md`, `docs/project-structure.md` | New env variable, new module folder, changed demo accounts or workflow |
| `.env.example` | A new environment variable |
| Dashboards (COL-08, PAY-11, FIN-03 light) | A change to what a list or count includes |
| History tabs / audit viewer (X-05) | A new write the BFF audits under a new action or entity name |

## Release order for a change that needs the BFF

1. Contract updated (this repo) and agreed with the BFF team.
2. Portal ships against the mock (hybrid mode for live routes), behind the page's permission.
3. BFF deploys the route on dev → add its prefix to `PORTAL_API_LIVE_ROUTES` → verify live.
4. Production: BFF first, then the portal.

Removing a field the portal reads happens only after the portal stopped reading it, in a later change.
