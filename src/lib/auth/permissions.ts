import type { MockStore } from "@/types/db";
import { getMockStore } from "../mock-api/store";
import { hasAnyPermission, hasPermission, type EffectiveGrant } from "./grants";

export { hasAnyPermission, hasPermission, type EffectiveGrant };

/** The back office channel; a `BLOCKED` row for it stops sign-in and every live session. */
export const BACK_OFFICE = "BACK_OFFICE";

/** Whether the account's back office access is blocked (spec X-01). */
export function isBackOfficeBlocked(userId: number, store: MockStore = getMockStore()): boolean {
  return store.user_channel_access.some(
    (row) =>
      row.user_account_id === userId &&
      row.channel === BACK_OFFICE &&
      row.status === "BLOCKED" &&
      !row.is_deleted
  );
}

/** An account's active role assignments of one audience, optionally narrowed to one organisation. */
function ownAssignments(
  userId: number,
  audience: "STAFF" | "MERCHANT",
  store: MockStore,
  organisationId?: number
) {
  return store.role_assignment.filter((assignment) => {
    if (assignment.user_account_id !== userId || assignment.is_deleted) return false;
    if (organisationId !== undefined && assignment.organisation_id !== organisationId)
      return false;
    return store.role.some(
      (row) => row.id === assignment.role_id && !row.is_deleted && row.audience === audience
    );
  });
}

/**
 * The one organisation a merchant's user holds roles at, from its active `MERCHANT`-audience
 * `role_assignment` rows. `undefined` if it holds none, or roles at more than one organisation,
 * which is ambiguous — the same way identity resolves no organisation claim at all when it can't
 * pick a single one. Used both to scope {@link getEffectiveGrants} and, for a real backend call,
 * as the organisation a merchant's session identifies itself as.
 */
export function merchantOrganisationId(
  userId: number,
  store: MockStore = getMockStore()
): number | undefined {
  const organisations = new Set(
    ownAssignments(userId, "MERCHANT", store)
      .map((assignment) => assignment.organisation_id)
      .filter((id): id is number => id != null)
  );
  return organisations.size === 1 ? [...organisations][0] : undefined;
}

/**
 * The mock BFF's grant resolution: active `role_assignment` → `role` → `role_permission` →
 * `permission` rows, read on every request so a change applies at once, counting only roles of the
 * account's own audience. A suspended, pending or deleted account, or one blocked from the back
 * office, holds nothing.
 *
 * A merchant's roles are scoped to one organisation (`role_assignment.organisation_id`); staff
 * roles are global and carry none. If a merchant's user somehow holds roles at more than one
 * organisation, which is ambiguous, this grants nothing rather than merging them.
 */
export function getEffectiveGrants(
  userId: number,
  store: MockStore = getMockStore()
): EffectiveGrant[] {
  const account = store.user_account.find((row) => row.id === userId);
  if (!account || account.is_deleted || account.status !== "ACTIVE") return [];
  if (isBackOfficeBlocked(userId, store)) return [];
  // An account only ever holds codes of its own audience: staff codes for staff, merchant codes
  // for merchants' users, whatever role rows say.
  const audience = account.user_type === "STAFF" ? "STAFF" : "MERCHANT";

  let assignments = ownAssignments(userId, audience, store);
  if (audience === "MERCHANT") {
    const organisationId = merchantOrganisationId(userId, store);
    if (organisationId === undefined) return [];
    assignments = ownAssignments(userId, audience, store, organisationId);
  }

  const codes = new Set<string>();
  for (const assignment of assignments) {
    for (const link of store.role_permission) {
      if (link.role_id !== assignment.role_id || link.is_deleted) continue;
      const permission = store.permission.find(
        (row) => row.id === link.permission_id && !row.is_deleted
      );
      if (permission) codes.add(permission.code);
    }
  }
  return [...codes].map((permissionCode) => ({ permissionCode }));
}
