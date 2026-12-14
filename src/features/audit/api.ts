import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema, createPaginatedSchema } from "@/lib/api/contracts";
import { withSessionApi } from "@/lib/api/session-api";
import { eatDayToUtcRange } from "@/lib/time";
import { sortParam, DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import {
  AUDIT_SORT_FIELDS,
  type AuditEntryView,
  type AuditListQuery,
  type AuditOptions,
  type AuditPage,
} from "./model";

const values = z.record(z.string(), z.unknown()).nullable();
const auditRow = z.object({
  id: z.number(),
  user_account_id: z.number().nullable(),
  user_name: z.string().nullable(),
  actor_type: z.enum(["USER", "API_CLIENT", "SYSTEM"]).nullable().optional(),
  api_client_id: z.number().nullable().optional(),
  api_client_name: z.string().nullable().optional(),
  organisation_id: z.number().nullable(),
  organisation_name: z.string().nullable(),
  channel: z.string().nullable(),
  action: z.string(),
  entity_type: z.string().nullable(),
  entity_id: z.number().nullable(),
  old_values: values,
  new_values: values,
  ip_address: z.string().nullable(),
  created_at: z.string(),
});
const pageSchema = createEnvelopeSchema(
  z.union([
    createPaginatedSchema(auditRow).extend({
      // Keys arrive as identity sends them: a totals map is data, not field names.
      totals: z.object({
        all: z.number(),
        today: z.number(),
        last7Days: z.number(),
        accessChanges: z.number().optional(),
        apiClientEvents: z.number().optional(),
        merchantChanges: z.number().optional(),
      }),
    }),
    z.null(),
  ])
);
const optionsSchema = createEnvelopeSchema(
  z.union([z.object({ actions: z.array(z.string()), entity_types: z.array(z.string()) }), z.null()])
);

const toView = (row: z.infer<typeof auditRow>): AuditEntryView => ({
  id: row.id,
  userId: row.user_account_id,
  actorType: row.actor_type ?? null,
  userName: row.user_name,
  apiClientId: row.api_client_id ?? null,
  apiClientName: row.api_client_name ?? null,
  organisationId: row.organisation_id,
  organisationName: row.organisation_name,
  channel: row.channel,
  action: row.action,
  entityType: row.entity_type,
  entityId: row.entity_id,
  oldValues: row.old_values,
  newValues: row.new_values,
  ipAddress: row.ip_address,
  createdAt: row.created_at,
});

/** Typed client for `/audit-logs` (contract → Audit log). */
export function createAuditApi(client: ApiClient, token: string) {
  const read = async (query: Record<string, string | number | undefined>): Promise<AuditPage> => {
    const reply = await client.request(
      { method: "GET", path: "/audit-logs", routeTemplate: "/audit-logs", token, query },
      pageSchema
    );
    if (!reply.success || !reply.data) throw new Error(reply.message);
    return { ...reply.data, items: reply.data.items.map(toView) };
  };
  return {
    /** A page of the log. Day filters are EAT days, sent as UTC instants (spec rule 8). */
    list(query: AuditListQuery): Promise<AuditPage> {
      const range =
        query.fromDay || query.toDay
          ? eatDayToUtcRange(query.fromDay ?? query.toDay!, query.toDay ?? query.fromDay)
          : undefined;
      return read({
        page: query.page ?? 1,
        pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
        user_account_id: query.userId,
        action: query.action || undefined,
        entity_type: query.entityType || undefined,
        entity_id: query.entityId,
        from: range?.from,
        to: range?.to,
        sort: sortParam(query.sort, AUDIT_SORT_FIELDS),
      });
    },
    /** The action and entity-type values the filters offer. */
    async options(): Promise<AuditOptions> {
      const reply = await client.request(
        { method: "GET", path: "/audit-logs/options", routeTemplate: "/audit-logs/options", token },
        optionsSchema
      );
      if (!reply.success || !reply.data) throw new Error(reply.message);
      return { actions: reply.data.actions, entityTypes: reply.data.entity_types };
    },
    /** One record's History tab: its rows, newest first. */
    async history(entityType: string, entityId: number): Promise<AuditEntryView[]> {
      return (await read({ entity_type: entityType, entity_id: entityId, pageSize: 100 })).items;
    },
  };
}

export const auditApi = {
  list: async (query: AuditListQuery) => (await withSessionApi(createAuditApi)).list(query),
  options: async () => (await withSessionApi(createAuditApi)).options(),
};
