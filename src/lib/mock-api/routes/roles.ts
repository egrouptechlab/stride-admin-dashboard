import { PERMISSIONS as P } from "../../auth/catalog";
import { hasAnyPermission, hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  isCurrentVersion,
  nowIso,
  refused,
  writeAudit,
} from "../core";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, Role } from "@/types/db";

// `/roles` and `/permissions` (contract → Roles): read by staff managers and audit readers; created,
// edited and redefined with `psp.role.manage`, never on a role the caller holds. The portal itself
// only ever reads `/roles`: identity-service has no write endpoints for roles or permissions, so
// create/update/delete/matrix stay mock-only, exercised here but never called for real.

type Audience = "STAFF" | "MERCHANT";
const AREA_OF_PREFIX: Readonly<Record<string, string>> = {
  merchant: "Onboarding",
  kyb: "Onboarding",
  feature: "Onboarding",
  collection: "Collections",
  suspense: "Collections",
  webhook: "Collections",
  provider: "Collections",
  fee: "Collections",
  payout: "Payouts",
  beneficiary: "Payouts",
  route: "Payouts",
  screening: "Payouts",
  ledger: "Finance",
  report: "Finance",
  float: "Finance",
  audit: "Administration",
  staff: "Administration",
  role: "Administration",
};
/** `psp.kyb.approve` → Onboarding; every `merchant.*` code → Merchant portal. */
const areaOf = (code: string): string =>
  code.startsWith("merchant.")
    ? "Merchant portal"
    : (AREA_OF_PREFIX[code.split(".")[1] ?? ""] ?? "Administration");
/** Who a permission is for: `merchant.*` codes for merchant roles, the rest for staff roles. */
const audienceOf = (code: string): Audience =>
  code.startsWith("merchant.") ? "MERCHANT" : "STAFF";
const isRoleCode = (code: string) => /^[A-Z][A-Z0-9_]{2,39}$/.test(code);

export function handleRoles(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, grants, userId } = ctx;
  if (parts[0] !== "roles" && parts[0] !== "permissions") return undefined;
  if (!hasAnyPermission(grants, [P.staffManage, P.auditView, P.roleManage])) return envelope(403);

  if (request.method === "GET") {
    if (parts[0] === "permissions" && parts.length === 1) return envelope(200, catalogue(store));
    if (parts[0] === "roles" && parts.length === 1)
      return envelope(
        200,
        liveRoles(store).map((role) => roleView(store, role))
      );
    return envelope(404);
  }
  if (!hasPermission(grants, P.roleManage)) return envelope(403);
  const body = (request.body ?? {}) as Record<string, unknown>;
  const write = (run: () => ApiEnvelope<unknown>) =>
    idempotent(
      store,
      userId,
      request.idempotencyKey,
      { path: request.path, method: request.method, body },
      run
    );

  if (request.method === "POST" && parts[0] === "roles" && parts.length === 1)
    return write(() => create(ctx, body));
  if (request.method === "POST" && parts[1] === "permissions" && parts.length === 2)
    return write(() => saveMatrix(ctx, body));

  const role = liveRoles(store).find((row) => row.id === Number(parts[1]));
  if (parts[0] !== "roles" || parts.length !== 2) return envelope(404);
  if (!role) return envelope(404);
  if (!isCurrentVersion(body.updated_at, role.updated_at))
    return envelope(409, roleView(store, role), "Changed by someone else", {
      errorCode: "STALE_VERSION",
    });
  if (ownRoleIds(store, userId).has(role.id))
    return refused(403, "SELF_ROLE", "You can't change a role you hold");

  if (request.method === "PATCH")
    return write(() => {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (name.length < 3 || name.length > 80)
        return invalid([{ field: "name", message: "Use 3 to 80 characters" }]);
      const before = { name: role.name, description: role.description };
      role.name = name;
      role.description =
        typeof body.description === "string" && body.description.trim()
          ? body.description.trim()
          : null;
      role.updated_at = nowIso();
      audit(store, userId, role, "ROLE_UPDATED", before, {
        name: role.name,
        description: role.description,
      });
      return envelope(200, roleView(store, role), "Role updated");
    });
  if (request.method === "DELETE")
    return write(() => {
      if (role.is_system) return refused(422, "SYSTEM_ROLE", "A built-in role can't be deleted");
      if (memberCount(store, role.id) > 0)
        return refused(422, "ROLE_IN_USE", "Remove the role from everyone first");
      role.is_deleted = true;
      role.updated_at = nowIso();
      audit(store, userId, role, "ROLE_DELETED", { code: role.code }, null);
      return envelope(200, null, "Role deleted");
    });
  return envelope(404);
}

function create(ctx: MockContext, body: Record<string, unknown>): ApiEnvelope<unknown> {
  const { store, userId } = ctx;
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const audience = body.audience;
  const problems = [
    ...(isRoleCode(code)
      ? []
      : [
          {
            field: "code",
            message: "3 to 40 capitals, digits or underscores, starting with a letter",
          },
        ]),
    ...(name.length >= 3 && name.length <= 80
      ? []
      : [{ field: "name", message: "Use 3 to 80 characters" }]),
    ...(audience === "STAFF" || audience === "MERCHANT"
      ? []
      : [{ field: "audience", message: "Choose back office or merchant" }]),
  ];
  if (problems.length) return invalid(problems);
  if (store.role.some((row) => !row.is_deleted && row.code === code))
    return invalid([{ field: "code", message: "Already in use" }], "DUPLICATE");
  const codes = Array.isArray(body.permissions) ? body.permissions.map(String) : [];
  const problem = permissionProblem(store, codes, audience as Role["audience"]);
  if (problem) return problem;
  const now = nowIso();
  const role: Role = {
    id: Math.max(0, ...store.role.map((row) => row.id)) + 1,
    code,
    name,
    description:
      typeof body.description === "string" && body.description.trim()
        ? body.description.trim()
        : null,
    audience: audience as Role["audience"],
    is_system: false,
    is_deleted: false,
    created_at: now,
    updated_at: now,
  };
  store.role.push(role);
  for (const permissionCode of codes) link(store, role.id, permissionCode, now);
  audit(store, userId, role, "ROLE_CREATED", null, { code, name, permissions: codes });
  return envelope(201, roleView(store, role), "Role created");
}

/** The matrix save: every change applies, or none does. */
function saveMatrix(ctx: MockContext, body: Record<string, unknown>): ApiEnvelope<unknown> {
  const { store, userId } = ctx;
  const changes = Array.isArray(body.changes) ? (body.changes as Record<string, unknown>[]) : null;
  if (!changes) return invalid([{ field: "changes", message: "Send the changes" }]);
  const own = ownRoleIds(store, userId);
  const plan: { role: Role; grant: string[]; revoke: string[] }[] = [];
  for (const change of changes) {
    const role = liveRoles(store).find((row) => row.id === Number(change.role_id));
    if (!role) return envelope(404, null, "Role not found");
    if (own.has(role.id))
      return refused(403, "SELF_ROLE", `You can't change ${role.name}: you hold it`);
    if (!isCurrentVersion(change.updated_at, role.updated_at))
      return envelope(409, roleView(store, role), `${role.name} was changed by someone else`, {
        errorCode: "STALE_VERSION",
      });
    const grant = Array.isArray(change.grant) ? change.grant.map(String) : [];
    const revoke = Array.isArray(change.revoke) ? change.revoke.map(String) : [];
    const problem = permissionProblem(store, [...grant, ...revoke], role.audience);
    if (problem) return problem;
    plan.push({ role, grant, revoke });
  }
  const now = nowIso();
  for (const { role, grant, revoke } of plan) {
    const before = permissionsOf(store, role.id);
    for (const code of grant) if (!before.includes(code)) link(store, role.id, code, now);
    for (const code of revoke) {
      const permission = store.permission.find((row) => row.code === code)!;
      for (const row of store.role_permission)
        if (row.role_id === role.id && row.permission_id === permission.id && !row.is_deleted) {
          row.is_deleted = true;
          row.updated_at = now;
        }
    }
    role.updated_at = now;
    audit(
      store,
      userId,
      role,
      "ROLE_PERMISSIONS_CHANGED",
      { permissions: before },
      { permissions: permissionsOf(store, role.id) }
    );
  }
  return envelope(200, { changed: plan.length }, "Permissions saved");
}

function permissionProblem(store: MockStore, codes: string[], audience: Role["audience"]) {
  const unknown = codes.filter(
    (code) => !store.permission.some((row) => row.code === code && !row.is_deleted)
  );
  if (unknown.length) return refused(422, "UNKNOWN_PERMISSION", `Unknown permission ${unknown[0]}`);
  const wrong = codes.find((code) => audienceOf(code) !== audience);
  if (wrong)
    return refused(
      422,
      "AUDIENCE_MISMATCH",
      `${wrong} is for ${audience === "STAFF" ? "merchant" : "staff"} roles`
    );
  return null;
}

function link(store: MockStore, roleId: number, code: string, now: string) {
  const permission = store.permission.find((row) => row.code === code)!;
  store.role_permission.push({
    id: Math.max(0, ...store.role_permission.map((row) => row.id)) + 1,
    role_id: roleId,
    permission_id: permission.id,
    is_deleted: false,
    created_at: now,
    updated_at: now,
  });
}

const liveRoles = (store: MockStore) => store.role.filter((role) => !role.is_deleted);

function ownRoleIds(store: MockStore, userId: number) {
  return new Set(
    store.role_assignment
      .filter((row) => row.user_account_id === userId && !row.is_deleted)
      .map((row) => row.role_id)
  );
}

const memberCount = (store: MockStore, roleId: number) =>
  new Set(
    store.role_assignment
      .filter((row) => row.role_id === roleId && !row.is_deleted && row.user_account_id !== null)
      .map((row) => row.user_account_id)
  ).size;

const permissionsOf = (store: MockStore, roleId: number) =>
  store.role_permission
    .filter((row) => row.role_id === roleId && !row.is_deleted)
    .map((row) => store.permission.find((permission) => permission.id === row.permission_id)?.code)
    .filter((code): code is string => Boolean(code))
    .sort();

function roleView(store: MockStore, role: Role) {
  return {
    id: role.id,
    code: role.code,
    name: role.name,
    description: role.description,
    audience: role.audience,
    is_system: role.is_system,
    permissions: permissionsOf(store, role.id),
    member_count: memberCount(store, role.id),
    updated_at: role.updated_at,
  };
}

function catalogue(store: MockStore) {
  return store.permission
    .filter((row) => !row.is_deleted)
    .map((row) => ({
      code: row.code,
      name: row.name,
      description: row.description,
      audience: audienceOf(row.code),
      area: areaOf(row.code),
    }));
}

function audit(
  store: MockStore,
  userId: number,
  role: Role,
  action: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null
) {
  writeAudit(store, {
    user_account_id: userId,
    action,
    entity_type: "role",
    entity_id: role.id,
    old_values: before,
    new_values: after,
  });
}
