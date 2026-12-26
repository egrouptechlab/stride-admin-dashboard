import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema } from "@/lib/api/contracts";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { withSessionApi } from "@/lib/api/session-api";
import type { AccessList, ApiClientView, MerchantUserView } from "./setup-model";

// Typed client for merchant users and API keys (contract → Onboarding setup and access).
// Collection and payout setup (ONB-07, ONB-08) are read and written directly against
// collection-service and payout-service: see collections/config/api.ts's configApi.

const nullable = z.string().nullable();

const roleSchema = z.object({ code: z.string(), name: z.string(), description: nullable });
const usersSchema = z.object({
  items: z.array(
    z.object({
      id: z.number(),
      user_account_id: z.number(),
      username: z.string().nullable().optional(),
      first_name: z.string(),
      middle_name: nullable,
      last_name: z.string(),
      email: nullable,
      phone_number: nullable,
      job_title: nullable,
      status: z.string(),
      status_description: nullable,
      account_status: z.string(),
      account_status_description: nullable.optional(),
      portal_access_status: z.string().nullable().optional(),
      portal_access_status_description: nullable.optional(),
      locked: z.boolean(),
      password_change_required: z.boolean(),
      owner: z.boolean(),
      roles: z.array(z.string()),
      permissions: z.array(z.string()).optional(),
      invited_by: z
        .object({ id: z.number(), name: z.string(), at: z.string() })
        .nullable()
        .optional(),
      created_by: z
        .object({ id: z.number(), name: z.string(), at: z.string() })
        .nullable()
        .optional(),
      created_at: z.string(),
      updated_at: z.string(),
    })
  ),
  roles: z.array(roleSchema),
  totalItems: z.number().optional(),
});

const clientSchema = z.object({
  id: z.number(),
  name: z.string(),
  environment: z.string(),
  client_key: z.string(),
  allowed_ips: z.array(z.string()).optional(),
  access_token_ttl_seconds: z.number(),
  roles: z.array(z.string()),
  status: z.string(),
  status_description: nullable,
  previous_secret_expires_at: nullable,
  last_used_at: nullable,
  created_at: z.string(),
  updated_at: z.string(),
});
const clientsSchema = z.object({
  items: z.array(clientSchema),
  roles: z.array(roleSchema),
  totalItems: z.number().optional(),
});
/**
 * Identity pages these lists (25 by default). The tabs show them whole, so they ask for its
 * largest page; `total` says when a merchant has more than one page holds.
 */
const ACCESS_LIST = { page: 1, pageSize: 100 } as const;
/** What creating or rotating a key returns: the secret, once (null on a replay). */
export const secretReplySchema = z.object({
  client: clientSchema,
  client_secret: z.string().nullable(),
});

export const toApiClient = (row: z.infer<typeof clientSchema>): ApiClientView => ({
  id: row.id,
  name: row.name,
  environment: row.environment,
  clientKey: row.client_key,
  allowedIps: row.allowed_ips ?? [],
  tokenTtlSeconds: row.access_token_ttl_seconds,
  roles: row.roles,
  status: row.status,
  statusDescription: row.status_description,
  previousSecretExpiresAt: row.previous_secret_expires_at,
  lastUsedAt: row.last_used_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const writeSchema = createEnvelopeSchema(z.unknown());
export type SetupWriteReply = z.infer<typeof writeSchema>;
type Body = Record<string, unknown>;

export function createMerchantSetupApi(client: ApiClient, token: string) {
  const get = async <T extends z.ZodType>(
    path: string,
    routeTemplate: ApiRouteTemplate,
    schema: T,
    query?: Record<string, string | number>
  ): Promise<z.infer<T> | null> => {
    const reply = await client.request(
      { method: "GET", path, routeTemplate, token, query },
      createEnvelopeSchema(z.union([schema, z.null()]))
    );
    const data = (reply as unknown as { data: unknown }).data;
    if (reply.resultCode === 404) return null;
    if (!reply.success || !data) throw new Error(reply.message);
    return data as z.infer<T>;
  };
  const write = (
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    routeTemplate: ApiRouteTemplate,
    idempotencyKey: string,
    body?: Body
  ) => client.request({ method, path, routeTemplate, token, body, idempotencyKey }, writeSchema);
  const at = (id: number) => `/merchants/${id}`;

  return {
    async users(id: number): Promise<AccessList<MerchantUserView> | null> {
      const row = await get(`${at(id)}/users`, "/merchants/:id/users", usersSchema, ACCESS_LIST);
      if (!row) return null;
      return {
        roles: row.roles,
        total: row.totalItems ?? row.items.length,
        items: row.items.map((user) => ({
          id: user.id,
          userAccountId: user.user_account_id,
          username: user.username ?? null,
          name: [user.first_name, user.middle_name, user.last_name].filter(Boolean).join(" "),
          email: user.email,
          phone: user.phone_number,
          jobTitle: user.job_title,
          status: user.status,
          statusDescription: user.status_description,
          accountStatus: user.account_status,
          accountStatusDescription: user.account_status_description ?? null,
          portalAccessStatus: user.portal_access_status ?? null,
          portalAccessStatusDescription: user.portal_access_status_description ?? null,
          locked: user.locked,
          passwordChangeRequired: user.password_change_required,
          owner: user.owner,
          roles: user.roles,
          permissions: user.permissions ?? [],
          createdBy: user.created_by ?? user.invited_by ?? null,
          createdAt: user.created_at,
          updatedAt: user.updated_at,
        })),
      };
    },
    async apiClients(id: number): Promise<AccessList<ApiClientView> | null> {
      const row = await get(
        `${at(id)}/api-clients`,
        "/merchants/:id/api-clients",
        clientsSchema,
        ACCESS_LIST
      );
      if (!row) return null;
      return {
        roles: row.roles,
        total: row.totalItems ?? row.items.length,
        items: row.items.map(toApiClient),
      };
    },

    createUser: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/users`, "/merchants/:id/users", key, body),
    updateUser: (id: number, userId: number, body: Body, key: string) =>
      write("PATCH", `${at(id)}/users/${userId}`, "/merchants/:id/users/:userId", key, body),
    userStatus: (id: number, userId: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/users/${userId}/status`,
        "/merchants/:id/users/:userId/status",
        key,
        body
      ),
    removeUser: (id: number, userId: number, key: string) =>
      write("DELETE", `${at(id)}/users/${userId}`, "/merchants/:id/users/:userId", key),
    unlockUser: (id: number, userId: number, key: string) =>
      write("POST", `${at(id)}/users/${userId}/unlock`, "/merchants/:id/users/:userId/unlock", key),
    portalAccess: (id: number, userId: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/users/${userId}/portal-access`,
        "/merchants/:id/users/:userId/portal-access",
        key,
        body
      ),
    resendCredentials: (id: number, userId: number, key: string) =>
      write(
        "POST",
        `${at(id)}/users/${userId}/resend-credentials`,
        "/merchants/:id/users/:userId/resend-credentials",
        key
      ),
    forcePasswordChange: (id: number, userId: number, key: string) =>
      write(
        "POST",
        `${at(id)}/users/${userId}/password-change`,
        "/merchants/:id/users/:userId/password-change",
        key
      ),
    createApiClient: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/api-clients`, "/merchants/:id/api-clients", key, body),
    updateApiClient: (id: number, clientId: number, body: Body, key: string) =>
      write(
        "PATCH",
        `${at(id)}/api-clients/${clientId}`,
        "/merchants/:id/api-clients/:clientId",
        key,
        body
      ),
    rotateApiClient: (id: number, clientId: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/api-clients/${clientId}/rotate`,
        "/merchants/:id/api-clients/:clientId/rotate",
        key,
        body
      ),
    apiClientStatus: (id: number, clientId: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/api-clients/${clientId}/status`,
        "/merchants/:id/api-clients/:clientId/status",
        key,
        body
      ),
  };
}

/** Bound to the signed-in user, for pages. */
export const merchantSetupApi = {
  users: async (id: number) => (await withSessionApi(createMerchantSetupApi)).users(id),
  apiClients: async (id: number) => (await withSessionApi(createMerchantSetupApi)).apiClients(id),
};
