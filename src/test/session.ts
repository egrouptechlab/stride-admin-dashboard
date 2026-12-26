import { vi } from "vitest";
import { ROLES, type PermissionCode } from "@/lib/auth/catalog";
import { DEMO_STAFF } from "./staff";

/**
 * Mocks @/lib/auth/session-server for an action or page test: no cookie, no token, no backend.
 * Call signInAs() (or giveCustomRole()) before exercising the code under test, and signOut() to
 * go back to signed-out. Must be imported before the module under test.
 */

interface TestSession {
  user: {
    id: number;
    firstName: string;
    lastName: string;
    name: string;
    email: string;
    initials: string;
    roles: string[];
    username: string;
    passwordChangeRequired: boolean;
  };
  grants: { permissionCode: string }[];
}

const state = vi.hoisted(() => ({
  session: null as TestSession | null,
  // A username's custom grants (from giveCustomRole), kept across a later signInAs() for the
  // same user: the account still holds the role it was given until signed in as someone else.
  customGrants: new Map<string, { permissionCode: string }[]>(),
}));

vi.mock("@/lib/auth/session-server", () => ({
  requireSession: vi.fn(async () => {
    if (!state.session) throw new Error("No session: call signInAs() first");
    return state.session;
  }),
  getSession: vi.fn(async () => state.session),
  getSessionUser: vi.fn(async () => state.session?.user ?? null),
  sessionCan: vi.fn(async (...codes: string[]) => {
    if (!state.session) return false;
    const held = state.session.grants;
    return codes.some((code) => held.some((grant) => grant.permissionCode === code));
  }),
}));

// withSessionApi() reads a cookie for its token; give it a non-empty one whenever signed in, so
// an action calling withSessionApi(createXApi) directly (not through a pre-bound export) doesn't
// throw "Sign in required" before the mocked api factory ever runs.
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: () => (state.session ? { value: "test-session-token" } : undefined),
  })),
}));

const names = (roleCodes: readonly string[]) =>
  ROLES.filter((role) => roleCodes.includes(role.code)).map((role) => role.name);

const sessionFor = (id: number, username: string, first: string, last: string, roles: string[]) => ({
  user: {
    id,
    firstName: first,
    lastName: last,
    name: `${first} ${last}`,
    email: `${username}@onwards.example`,
    initials: `${first[0]}${last[0]}`.toUpperCase(),
    roles: names(roles),
    username,
    passwordChangeRequired: false,
  },
  grants: [...new Set(roles.flatMap((code) => ROLES.find((role) => role.code === code)?.permissions ?? []))].map(
    (permissionCode) => ({ permissionCode })
  ),
});

/** Signs in as one of DEMO_STAFF's seeded accounts, with its real roles' permissions, or with
 * giveCustomRole()'s grants if that account was last given a custom role. */
export function signInAs(username: string): void {
  const id = DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
  const staff = DEMO_STAFF[id - 1];
  if (!staff) throw new Error(`No demo account ${username}`);
  state.session = sessionFor(id, staff.username, staff.first, staff.last, staff.roles);
  const custom = state.customGrants.get(username);
  if (custom) state.session.grants = custom;
}

/** Signs in with exactly `permissions`, no built-in role's grants: for rules a mix of built-in
 * roles can't isolate. The account keeps these until given another custom role. */
export function giveCustomRole(username: string, permissions: readonly PermissionCode[]): void {
  state.customGrants.set(username, permissions.map((permissionCode) => ({ permissionCode })));
  signInAs(username);
}

export function signOut(): void {
  state.session = null;
}
