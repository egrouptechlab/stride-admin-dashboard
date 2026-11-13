import type { PermissionCode } from "@/lib/auth/catalog";
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore } from "@/lib/mock-api/store";

/**
 * Gives a demo account a custom role holding exactly `permissions`, in place of the roles it
 * holds: for rules about a mix of permissions no built-in role has (roles can be created and
 * redefined in the portal, contract → Roles). Call after `resetMockStore()`.
 */
export function giveCustomRole(username: string, permissions: readonly PermissionCode[]) {
  const store = getMockStore();
  const userId = DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
  if (!userId) throw new Error(`No demo account ${username}`);
  const now = new Date().toISOString();
  const tracked = (id: number) => ({ id, is_deleted: false, created_at: now, updated_at: now });
  const nextId = (rows: readonly { id: number }[]) => Math.max(0, ...rows.map((row) => row.id)) + 1;

  const roleId = nextId(store.role);
  store.role.push({
    ...tracked(roleId),
    code: `TEST_ROLE_${roleId}`,
    name: `Test role ${roleId}`,
    description: "A role made for one test",
    audience: "STAFF",
    is_system: false,
  });
  for (const code of permissions) {
    const permission = store.permission.find((row) => row.code === code);
    if (!permission) throw new Error(`Unknown permission ${code}`);
    store.role_permission.push({
      ...tracked(nextId(store.role_permission)),
      role_id: roleId,
      permission_id: permission.id,
    });
  }
  for (const assignment of store.role_assignment)
    if (assignment.user_account_id === userId) assignment.is_deleted = true;
  store.role_assignment.push({
    ...tracked(nextId(store.role_assignment)),
    role_id: roleId,
    user_account_id: userId,
  });
}
