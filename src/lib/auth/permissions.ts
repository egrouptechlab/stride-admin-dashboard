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

/**
 * The mock BFF's grant resolution: active `role_assignment` → `role` → `role_permission` →
 * `permission` rows, read on every request so a change applies at once. A suspended, pending
 * or deleted account, or one blocked from the back office, holds nothing.
 */
export function getEffectiveGrants(
  userId: number,
  store: MockStore = getMockStore()
): EffectiveGrant[] {
  const account = store.user_account.find((row) => row.id === userId);
  if (!account || account.is_deleted || account.status !== "ACTIVE") return [];
  if (isBackOfficeBlocked(userId, store)) return [];
  const codes = new Set<string>();
  for (const assignment of store.role_assignment) {
    if (assignment.user_account_id !== userId || assignment.is_deleted) continue;
    const role = store.role.find((row) => row.id === assignment.role_id && !row.is_deleted);
    if (!role) continue;
    for (const link of store.role_permission) {
      if (link.role_id !== role.id || link.is_deleted) continue;
      const permission = store.permission.find(
        (row) => row.id === link.permission_id && !row.is_deleted
      );
      if (permission) codes.add(permission.code);
    }
  }
  return [...codes].map((permissionCode) => ({ permissionCode }));
}
