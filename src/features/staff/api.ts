import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema, createPaginatedSchema } from "@/lib/api/contracts";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import { withSessionApi } from "@/lib/api/session-api";
import { eatDayToUtcRange } from "@/lib/time";
import { type RoleOption, type StaffListQuery, type StaffPage, type StaffView } from "./model";

const staffRow = z.object({
  id: z.number(),
  username: z.string(),
  first_name: z.string(),
  middle_name: z.string().nullable(),
  last_name: z.string(),
  email: z.string().nullable(),
  phone_number_masked: z.string().nullable(),
  status: z.string(),
  status_description: z.string().nullable(),
  roles: z.array(z.object({ code: z.string(), name: z.string() })),
  channel_access: z.array(
    z.object({ channel: z.string(), status: z.string(), status_description: z.string().nullable() })
  ),
  locked: z.boolean().optional(),
  password_change_required: z.boolean().optional(),
  permissions: z.array(z.string()).optional(),
  created_by: z.object({ id: z.number(), name: z.string(), at: z.string() }).nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});
const roleRow = z.object({
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  audience: z.string(),
  permissions: z.array(z.string()),
  locked: z.boolean().optional(),
  updated_at: z.string().optional(),
});
const writeReply = createEnvelopeSchema(z.union([staffRow, z.null()]));
const roleWriteReply = createEnvelopeSchema(z.union([roleRow, z.null()]));

export type StaffRow = z.infer<typeof staffRow>;
export type StaffWriteReply = z.infer<typeof writeReply>;
export type RoleRow = z.infer<typeof roleRow>;
export type RoleWriteReply = z.infer<typeof roleWriteReply>;

/**
 * Locked roles are read as locked and a missing version stamp as empty, so a role the portal
 * can't vouch for is never offered for editing without a version to send back.
 */
export function toRoleOption(row: RoleRow): RoleOption {
  return {
    code: row.code,
    name: row.name,
    description: row.description,
    audience: row.audience,
    permissions: row.permissions,
    locked: row.locked ?? true,
    updatedAt: row.updated_at ?? "",
  };
}

export function toStaffView(row: StaffRow): StaffView {
  const backOffice = row.channel_access.find((access) => access.channel === "BACK_OFFICE");
  return {
    id: row.id,
    username: row.username,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    name: [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(" "),
    email: row.email,
    phoneMasked: row.phone_number_masked,
    status: row.status,
    statusDescription: row.status_description,
    roles: row.roles,
    backOffice: backOffice?.status ?? "ACTIVE",
    backOfficeNote: backOffice?.status_description ?? null,
    locked: row.locked ?? null,
    passwordChangeRequired: row.password_change_required ?? null,
    permissions: row.permissions ?? [],
    createdBy: row.created_by ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

type Body = Record<string, unknown>;

/** Typed client for `/users` and `/roles` (contract → Staff and roles). */
export function createStaffApi(client: ApiClient, token: string) {
  const write = (
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    routeTemplate:
      | "/users"
      | "/users/:id"
      | "/users/:id/status"
      | "/users/:id/roles"
      | "/users/:id/roles/:roleCode"
      | "/users/:id/channel-access"
      | "/users/:id/reset-credentials",
    idempotencyKey: string,
    body?: Body
  ) => client.request({ method, path, routeTemplate, token, body, idempotencyKey }, writeReply);
  // Same shape as `write`, but a role comes back, not a staff row.
  const writeRole = (
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    routeTemplate:
      | "/roles"
      | "/roles/:code"
      | "/roles/:code/permissions"
      | "/roles/:code/permissions/:permissionCode",
    body?: Body
  ) =>
    client.request(
      { method, path, routeTemplate, token, body, idempotencyKey: crypto.randomUUID() },
      roleWriteReply
    );

  return {
    async list(query: StaffListQuery): Promise<StaffPage> {
      const range =
        query.fromDay || query.toDay
          ? eatDayToUtcRange(query.fromDay ?? query.toDay!, query.toDay ?? query.fromDay)
          : undefined;
      const reply = await client.request(
        {
          method: "GET",
          path: "/users",
          routeTemplate: "/users",
          token,
          query: {
            page: query.page ?? 1,
            pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
            search: query.search?.trim() || undefined,
            status: query.status || undefined,
            from: range?.from,
            to: range?.to,
          },
        },
        createEnvelopeSchema(
          z.union([
            createPaginatedSchema(staffRow).extend({ totals: z.record(z.string(), z.number()) }),
            z.null(),
          ])
        )
      );
      if (!reply.success || !reply.data) throw new Error(reply.message);
      return { ...reply.data, items: reply.data.items.map(toStaffView) };
    },
    async detail(id: number): Promise<StaffView | null> {
      const reply = await client.request(
        { method: "GET", path: `/users/${id}`, routeTemplate: "/users/:id", token },
        createEnvelopeSchema(z.union([staffRow, z.null()]))
      );
      return reply.success && reply.data ? toStaffView(reply.data) : null;
    },
    async roles(): Promise<RoleOption[]> {
      const reply = await client.request(
        { method: "GET", path: "/roles", routeTemplate: "/roles", token },
        createEnvelopeSchema(z.union([z.array(roleRow), z.null()]))
      );
      if (!reply.success || !reply.data) throw new Error(reply.message);
      return reply.data.map(toRoleOption);
    },
    createRole: (body: { code: string; name: string; description?: string }) =>
      writeRole("POST", "/roles", "/roles", body),
    updateRole: (code: string, body: { name: string; description?: string; updatedAt: string }) =>
      writeRole("PATCH", `/roles/${encodeURIComponent(code)}`, "/roles/:code", {
        name: body.name,
        description: body.description,
        updated_at: body.updatedAt,
      }),
    grantRolePermission: (code: string, permissionCode: string) =>
      writeRole(
        "POST",
        `/roles/${encodeURIComponent(code)}/permissions`,
        "/roles/:code/permissions",
        { permission_code: permissionCode }
      ),
    revokeRolePermission: (code: string, permissionCode: string) =>
      writeRole(
        "DELETE",
        `/roles/${encodeURIComponent(code)}/permissions/${encodeURIComponent(permissionCode)}`,
        "/roles/:code/permissions/:permissionCode"
      ),
    create: (body: Body, key: string) => write("POST", "/users", "/users", key, body),
    update: (id: number, body: Body, key: string) =>
      write("PATCH", `/users/${id}`, "/users/:id", key, body),
    setStatus: (id: number, body: Body, key: string) =>
      write("POST", `/users/${id}/status`, "/users/:id/status", key, body),
    assignRole: (id: number, roleCode: string, key: string) =>
      write("POST", `/users/${id}/roles`, "/users/:id/roles", key, { role_code: roleCode }),
    removeRole: (id: number, roleCode: string, key: string) =>
      write(
        "DELETE",
        `/users/${id}/roles/${encodeURIComponent(roleCode)}`,
        "/users/:id/roles/:roleCode",
        key
      ),
    setChannel: (id: number, body: Body, key: string) =>
      write("POST", `/users/${id}/channel-access`, "/users/:id/channel-access", key, body),
    resetCredentials: (id: number, body: Body, key: string) =>
      write("POST", `/users/${id}/reset-credentials`, "/users/:id/reset-credentials", key, body),
  };
}

/** Bound to the signed-in user, for pages. */
export const staffApi = {
  list: async (query: StaffListQuery) => (await withSessionApi(createStaffApi)).list(query),
  roles: async () => (await withSessionApi(createStaffApi)).roles(),
  createRole: async (body: { code: string; name: string; description?: string }) =>
    (await withSessionApi(createStaffApi)).createRole(body),
  updateRole: async (
    code: string,
    body: { name: string; description?: string; updatedAt: string }
  ) => (await withSessionApi(createStaffApi)).updateRole(code, body),
  grantRolePermission: async (code: string, permissionCode: string) =>
    (await withSessionApi(createStaffApi)).grantRolePermission(code, permissionCode),
  revokeRolePermission: async (code: string, permissionCode: string) =>
    (await withSessionApi(createStaffApi)).revokeRolePermission(code, permissionCode),
};
