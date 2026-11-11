# Testing the PSP portal

Vitest + jsdom + Testing Library. Tests sit next to the code (`*.test.ts(x)`); cross-cutting tests in
`src/test/`. CI runs `yarn lint`, `yarn typecheck`, `yarn test:run` and `yarn build` on every PR.

## Tests cover business logic only (decided 2026-11-11)

Write a test when it proves a **rule**: money, permissions and access, separation of duties,
validation, a mapping that carries a rule (masking, exact amounts, EAT↔UTC), a derived value, or a
refusal the mock BFF must give. **Don't** write tests that only check rendering, layout, styling,
copy, loading/empty/error states or that a component calls a callback: `psp-verify` checks those in
the browser. Existing UI tests in kept code stay (never delete a test to make the suite pass); just
don't add new ones.

## What each kind covers

| Kind | Pattern | Copy from |
|---|---|---|
| Pure rule | Call the function (formatter, parser, Damm check, stage derivation, workspace resolution); assert outputs, edge cases and refusals | `src/lib/format.test.ts` |
| Server Action | `vi.mock("server-only")`, `vi.mock("next/headers")` with a cookie from `issueMockToken(userId)`, `vi.mock("next/cache")`; `resetMockStore()` in `beforeEach`; call the action, assert the `ActionResult` and the mock store | `src/features/providers/actions.test.ts` |
| API mapping (when it carries a rule) | Inject a fake `ApiClient` into `createXApi(client, token)`; assert the request shape and the rule in the view model (masked stays masked, money exact) | `src/features/providers/api.test.ts` |
| Mock BFF | Call `handleMockRequest` with a request; assert envelope, status, refusal codes | `src/lib/mock-api/handlers.test.ts` |
| Cross-cutting | Grants → workspaces and menus, design tokens (contrast), route inventory | `src/components/portal/workspaces.test.ts`, `src/test/design-tokens.test.ts` |

## What every change needs

- **Each rule tested once** at the layer that enforces it: input rules in the action, rule-carrying
  mapping in `api.ts`, pure rules in their function, refusals in the mock BFF.
- **Permission both ways:** a user with the code can; a user without gets 403 from the action, and
  the menu/workspace resolution leaves the page out.
- **Maker-checker:** the mock BFF refuses the maker with the service's code; the action passes the
  refusal through with the code.
- **Money:** whole numbers only (a fraction → 422 on the field); `KES 12,500`; large amounts
  (≥ 2^53) survive as strings.
- **Masking and secrets:** no `*_hash`, `*_enc`, secret or raw phone in a view model or action result;
  a phone search sends the number in the body, not the query.
- **Idempotency and staleness:** the same key replays the first result; a stale version → 409.
- **Write the test first and watch it fail** for the reason the change fixes. Never weaken, skip or
  delete a test to pass.

Don't write snapshot tests, tests of class names (except tokens), rendering or state tests, or a
second test of a rule already covered.

## What these tests cannot prove

Say so in the PR and the verify report whenever a change depends on one:

- the real BFF matches the contract (field names, casing, paging, error codes) — only live/hybrid
  mode against a running BFF shows it;
- layout, contrast, focus order and responsiveness in a real browser;
- server/client boundaries and Next.js 16 runtime behaviour (`proxy.ts`, caching, `revalidatePath`);
- the in-between states of cross-service actions arriving over time.

`psp-verify` covers these by running the app and driving it in a browser.

## Running in the browser

1. `cp .env.example .env.local` (mock mode). `yarn dev`, wait for <http://localhost:3000/login>.
2. Sign in with a demo account for the role under test (the login page lists them in mock mode;
   `README.md` → Demo accounts). Use one account per role in the spec's role table, and two
   different approvers for maker-checker.
3. Restarting `yarn dev` resets the mock store and signs everyone out.
4. Live or hybrid mode only against a **non-production** BFF the user names; never production data.
