import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema } from "@/lib/api/contracts";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { withSessionApi } from "@/lib/api/session-api";
import type { PermissionView, RoleView } from "./model";
import { AREAS, type RoleChange } from "./rules";

// Typed client for `/roles` and `/permissions` (contract → Roles).

const audience = z.enum(["STAFF", "MERCHANT"]);
const role = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  audience,
  is_system: z.boolean(),
  permissions: z.array(z.string()),
  member_count: z.number(),
  updated_at: z.string(),
});
const permission = z.object({
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  audience,
  area: z.enum(AREAS),
});
const writeReply = createEnvelopeSchema(z.unknown());
export type RoleWriteReply = z.infer<typeof writeReply>;

export function createRolesApi(client: ApiClient, token: string) {
  async function read<T extends z.ZodType>(
    path: string,
    routeTemplate: ApiRouteTemplate,
    schema: T
  ) {
    const reply = (await client.request(
      { method: "GET", path, routeTemplate, token },
      createEnvelopeSchema(z.unknown())
    )) as { success: boolean; message: string; data: unknown };
    if (!reply.success) throw new Error(reply.message);
    return schema.parse(reply.data) as z.infer<T>;
  }
  const write = (
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    routeTemplate: ApiRouteTemplate,
    body: unknown,
    idempotencyKey: string
  ): Promise<RoleWriteReply> =>
    client.request({ method, path, routeTemplate, token, body, idempotencyKey }, writeReply);

  return {
    async roles(): Promise<RoleView[]> {
      return (await read("/roles", "/roles", z.array(role))).map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        description: row.description,
        audience: row.audience,
        isSystem: row.is_system,
        permissions: row.permissions,
        memberCount: row.member_count,
        updatedAt: row.updated_at,
      }));
    },
    permissions: (): Promise<PermissionView[]> =>
      read("/permissions", "/permissions", z.array(permission)),
    create: (body: Record<string, unknown>, key: string) =>
      write("POST", "/roles", "/roles", body, key),
    update: (id: number, body: Record<string, unknown>, key: string) =>
      write("PATCH", `/roles/${id}`, "/roles/:id", body, key),
    remove: (id: number, updatedAt: string, key: string) =>
      write("DELETE", `/roles/${id}`, "/roles/:id", { updated_at: updatedAt }, key),
    saveMatrix: (changes: RoleChange[], key: string) =>
      write("POST", "/roles/permissions", "/roles/permissions", { changes }, key),
  };
}

export const rolesApi = {
  roles: async () => (await withSessionApi(createRolesApi)).roles(),
  permissions: async () => (await withSessionApi(createRolesApi)).permissions(),
};
