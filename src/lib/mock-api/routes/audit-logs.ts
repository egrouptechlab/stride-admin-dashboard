import { PERMISSIONS as P } from "../../auth/catalog";
import { hasAnyPermission, hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope, newestFirst, pageOf, pageParams } from "../core";
import { personOf } from "./accounts";
import { type ApiEnvelope } from "@/types/api";
import type { AuditLog, MockStore } from "@/types/db";

const LIST_KEYS = new Set([
  "page",
  "pageSize",
  "user_account_id",
  "organisation_id",
  "action",
  "entity_type",
  "entity_id",
  "from",
  "to",
]);

/**
 * Who may read one record's History tab without `psp.audit.view` (spec X-05): whoever may view
 * the record's page. Feature briefs add their entity types here.
 */
const HISTORY_VIEWERS: Record<string, readonly string[]> = {
  user_account: [P.staffManage],
  organisation: [P.merchantView, P.collectionView, P.payoutView, P.ledgerView],
};

function auditView(store: MockStore, row: AuditLog) {
  const account = row.user_account_id
    ? store.user_account.find((user) => user.id === row.user_account_id)
    : undefined;
  const person = account ? personOf(store, account) : undefined;
  return {
    ...row,
    user_name: person ? `${person.first_name} ${person.last_name}` : null,
    organisation_name: row.organisation_id
      ? (store.organisation.find((org) => org.id === row.organisation_id)?.legal_name ?? null)
      : null,
  };
}

const instant = (value: string | null) => (value === null ? null : Date.parse(value));

/** `GET /audit-logs` and `GET /audit-logs/:id`: the read-only audit log (contract → Audit log). */
export function handleAuditLogs(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants } = ctx;
  if (parts[0] !== "audit-logs") return undefined;
  if (request.method !== "GET") return envelope(422, null, "The audit log is read-only");

  if (parts.length === 2) {
    if (!hasPermission(grants, P.auditView)) return envelope(403);
    const row = store.audit_log.find((entry) => entry.id === Number(parts[1]));
    return row ? envelope(200, auditView(store, row)) : envelope(404);
  }

  const paging = pageParams(query);
  if (!paging || [...query.keys()].some((key) => !LIST_KEYS.has(key))) return envelope(422);
  const entityType = query.get("entity_type");
  const entityId = query.get("entity_id");
  const history =
    entityType !== null &&
    entityId !== null &&
    hasAnyPermission(grants, HISTORY_VIEWERS[entityType] ?? []);
  if (!hasPermission(grants, P.auditView) && !history) return envelope(403);

  const from = instant(query.get("from"));
  const to = instant(query.get("to"));
  if (Number.isNaN(from) || Number.isNaN(to))
    return envelope(422, null, "from and to are ISO-8601 instants");
  const equals = (key: string, value: unknown) =>
    query.get(key) === null || String(value) === query.get(key);
  const rows = store.audit_log
    .filter(
      (row) =>
        equals("user_account_id", row.user_account_id) &&
        equals("organisation_id", row.organisation_id) &&
        equals("action", row.action) &&
        equals("entity_type", row.entity_type) &&
        equals("entity_id", row.entity_id) &&
        (from === null || Date.parse(row.created_at) >= from) &&
        (to === null || Date.parse(row.created_at) < to)
    )
    .sort(newestFirst)
    .map((row) => auditView(store, row));
  return envelope(200, pageOf(rows, paging.page, paging.pageSize));
}
