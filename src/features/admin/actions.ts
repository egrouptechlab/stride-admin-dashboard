"use server";
/**
 * Server Actions for staff accounts, roles, permissions and role grants.
 *
 * Each action re-checks the session and validates its input with Zod before
 * checking permission (and pillar scope where it applies), then calls the
 * feature API and revalidates affected routes. The API enforces the same
 * rules again and writes the audit entry; these checks only fail fast.
 */
import { revalidatePath } from "next/cache";
import { actionResult, apiActionResult, invalidInput } from "@/lib/api/action-result";
import type { SortState } from "@/components/data-table/sorting";
import { cleanListQuery } from "@/lib/api/list";
import { withSessionApi } from "@/lib/api/session-api";
import { requireSession } from "@/lib/auth/session-server";
import { hasPermission } from "@/lib/auth/permissions";
import { createAdminApi } from "./api";
import {
  permissionInputSchema,
  roleInputSchema,
  rolePermissionInputSchema,
  roleUpdateSchema,
  userInputSchema,
  userRoleInputSchema,
  userUpdateSchema,
} from "./schemas";

const denied = () => actionResult(403, "Permission denied");
/** API field names → the staff, role and permission forms' field names, for field errors. */
const userFields = {
  first_name: "firstName",
  middle_name: "middleName",
  last_name: "lastName",
  username: "username",
  email: "email",
  phone_number: "phoneNumber",
};
const roleFields = { code: "code", name: "name", description: "description" };
const permissionFields = { ...roleFields, module: "module" };
function admin() {
  return withSessionApi(createAdminApi);
}
function refresh() {
  revalidatePath("/admin/users");
  revalidatePath("/admin/permissions");
}
function allowed(grants: Awaited<ReturnType<typeof requireSession>>["grants"], code: string) {
  return hasPermission(grants, code);
}

export async function listUsersAction(query: {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  /** A displayed column to sort by, applied across every matching account. */
  sort?: unknown;
}) {
  const session = await requireSession();
  if (!allowed(session.grants, "USER_WRITE")) return { ...denied(), data: null };
  const page = query.page ?? 1,
    pageSize = query.pageSize ?? 25;
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100 ||
    (query.search?.length ?? 0) > 120 ||
    (query.status && !["ACTIVE", "INACTIVE", "DISABLED"].includes(query.status))
  )
    return { ...actionResult(422, "Check staff filters"), data: null };
  try {
    const clean = cleanListQuery(
      { page, pageSize, search: query.search, sort: query.sort as SortState | undefined },
      { sort: ["staff", "username", "email", "phone", "roles", "scope", "status", "updated"] }
    );
    return {
      ...actionResult(200, "OK"),
      data: await (await admin()).users({ ...clean, status: query.status }),
    };
  } catch {
    return { ...actionResult(500, "Could not load staff"), data: null };
  }
}

/**
 * A user's active role grants, for the role grants dialog when the user list arrived
 * without them (the API may send only the derived `role_names`).
 */
export async function userGrantsAction(userId: unknown) {
  const session = await requireSession();
  if (!allowed(session.grants, "USER_WRITE")) return { ...denied(), data: null };
  if (typeof userId !== "number" || !Number.isSafeInteger(userId) || userId < 1)
    return { ...actionResult(422, "Check the staff member"), data: null };
  try {
    const rows = await (await admin()).userRoles();
    return {
      ...actionResult(200, "OK"),
      data: rows.filter(
        (row) => row.user_id === userId && !row.is_deleted && row.status === "ACTIVE"
      ),
    };
  } catch {
    return { ...actionResult(500, "Could not load role grants"), data: null };
  }
}

export async function createUserAction(input: unknown) {
  const session = await requireSession();
  if (!allowed(session.grants, "USER_WRITE")) return denied();
  const parsed = userInputSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the staff details");
  try {
    const response = await (
      await admin()
    ).createUser({
      first_name: parsed.data.firstName,
      middle_name: parsed.data.middleName,
      last_name: parsed.data.lastName,
      username: parsed.data.username,
      email: parsed.data.email,
      phone_number: parsed.data.phoneNumber,
    });
    if (response.success) refresh();
    return apiActionResult(response, userFields);
  } catch {
    return actionResult(500, "Could not create staff member");
  }
}
export async function updateUserAction(input: unknown) {
  const session = await requireSession();
  if (!allowed(session.grants, "USER_WRITE")) return denied();
  const parsed = userUpdateSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the staff details");
  if (parsed.data.id === session.user.id && parsed.data.status && parsed.data.status !== "ACTIVE")
    return actionResult(403, "You cannot disable your own account");
  try {
    const response = await (
      await admin()
    ).updateUser(parsed.data.id, {
      first_name: parsed.data.firstName,
      middle_name: parsed.data.middleName,
      last_name: parsed.data.lastName,
      email: parsed.data.email,
      phone_number: parsed.data.phoneNumber,
      status: parsed.data.status,
    });
    if (response.success) refresh();
    return apiActionResult(response, userFields, response.success ? 200 : response.resultCode);
  } catch {
    return actionResult(500, "Could not update staff member");
  }
}
export async function setUserRoleAction(input: unknown) {
  const session = await requireSession();
  if (!allowed(session.grants, "USER_WRITE")) return denied();
  const parsed = userRoleInputSchema.safeParse(input);
  if (!parsed.success) return actionResult(422, "Check the role grant");
  if (parsed.data.userId === session.user.id && !parsed.data.enabled)
    return actionResult(403, "You cannot revoke your own role");
  try {
    const client = await admin();
    const existing = (await client.userRoles()).find(
      (row) =>
        row.user_id === parsed.data.userId &&
        row.role_id === parsed.data.roleId &&
        row.pillar_id === parsed.data.pillarId
    );
    if (
      existing &&
      existing.is_deleted === !parsed.data.enabled &&
      existing.status === (parsed.data.enabled ? "ACTIVE" : "INACTIVE")
    )
      return actionResult(200, "No change", existing.id);
    if (!existing && !parsed.data.enabled) return actionResult(200, "No change");
    const response = await client.setUserRole(parsed.data, existing?.id);
    if (response.success) refresh();
    return actionResult(
      response.success ? 200 : response.resultCode,
      response.message,
      response.data?.id
    );
  } catch {
    return actionResult(500, "Could not update role grant");
  }
}
export async function createRoleAction(input: unknown) {
  const session = await requireSession();
  if (!allowed(session.grants, "USER_WRITE")) return denied();
  const parsed = roleInputSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the role details");
  try {
    const response = await (await admin()).createRole(parsed.data);
    if (response.success) refresh();
    return apiActionResult(response, roleFields);
  } catch {
    return actionResult(500, "Could not create role");
  }
}
export async function updateRoleAction(input: unknown) {
  const session = await requireSession();
  if (!allowed(session.grants, "USER_WRITE")) return denied();
  const parsed = roleUpdateSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the role details");
  try {
    const response = await (
      await admin()
    ).updateRole(parsed.data.id, { name: parsed.data.name, description: parsed.data.description });
    if (response.success) refresh();
    return apiActionResult(response, roleFields);
  } catch {
    return actionResult(500, "Could not update role");
  }
}
export async function createPermissionAction(input: unknown) {
  const session = await requireSession();
  if (!allowed(session.grants, "USER_WRITE")) return denied();
  const parsed = permissionInputSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the permission details");
  try {
    const response = await (await admin()).createPermission(parsed.data);
    if (response.success) refresh();
    return apiActionResult(response, permissionFields);
  } catch {
    return actionResult(500, "Could not create permission");
  }
}
export async function setRolePermissionAction(input: unknown) {
  const session = await requireSession();
  if (!allowed(session.grants, "USER_WRITE")) return denied();
  const parsed = rolePermissionInputSchema.safeParse(input);
  if (!parsed.success) return actionResult(422, "Check the permission grant");
  try {
    const client = await admin();
    // The matrix lists every grant, retired ones included, in a single call.
    const existing = (await client.matrix()).grants.find(
      (row) => row.role_id === parsed.data.roleId && row.permission_id === parsed.data.permissionId
    );
    if (
      existing &&
      existing.is_deleted === !parsed.data.enabled &&
      existing.status === (parsed.data.enabled ? "ACTIVE" : "INACTIVE")
    )
      return actionResult(200, "No change", existing.id);
    if (!existing && !parsed.data.enabled) return actionResult(200, "No change");
    const response = await client.setRolePermission(parsed.data, existing?.id);
    if (response.success) refresh();
    return actionResult(
      response.success ? 200 : response.resultCode,
      response.message,
      response.data?.id
    );
  } catch {
    return actionResult(500, "Could not update permission grant");
  }
}
