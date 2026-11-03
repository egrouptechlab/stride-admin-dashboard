import { getMockStore } from "@/lib/mock-api/store";

/**
 * Removes the given permission codes from every role the user holds in the mock store, so a test
 * can state "this user lacks X" directly. Other holders of those roles lose the codes too; the
 * store is reset before each test.
 */
export function revokeCodes(userId: number, codes: readonly string[]): void {
  const store = getMockStore();
  const roleIds = new Set(
    store.user_role.filter((row) => row.user_id === userId).map((row) => row.role_id)
  );
  const permissionIds = new Set(
    store.permission.filter((row) => codes.includes(row.code)).map((row) => row.id)
  );
  store.role_permission = store.role_permission.filter(
    (row) => !(roleIds.has(row.role_id) && permissionIds.has(row.permission_id))
  );
}
