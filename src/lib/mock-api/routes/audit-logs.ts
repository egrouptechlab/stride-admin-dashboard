import { PERMISSIONS as P } from "../../auth/catalog";
import { hasAnyPermission, hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope, newestFirst, pageOf, pageParams, sortedBy } from "../core";
import { personOf } from "./accounts";
import { type ApiEnvelope } from "@/types/api";
import type { AuditLog, MockStore } from "@/types/db";

const LIST_KEYS = new Set([
  "sort",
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

// Sort fields (contract → Audit log); anything else is 422.
const AUDIT_SORTS = {
  created_at: (row: AuditLog) => row.created_at,
  action: (row: AuditLog) => row.action,
};

const DAY_MS = 24 * 3_600_000;
/** EAT midnight today as an instant: the "today" tile counts the East Africa day (rule 8). */
const eatMidnight = (now: number) => {
  const eat = now + 3 * 3_600_000;
  return eat - (eat % DAY_MS) - 3 * 3_600_000;
};

/** The attention cards' actions, as identity groups them (last seven days). */
const GROUPS = {
  accessChanges:
    /^(STAFF_(CREATED|STATUS_CHANGED|ROLE_ASSIGNED|ROLE_REMOVED|CREDENTIALS_RESET)|MERCHANT_USER_(ROLES_CHANGED|SUSPENDED|REACTIVATED|REMOVED))$/,
  apiClientEvents: /^API_CLIENT_/,
  merchantChanges: /^(MERCHANT_CREATED|MERCHANT_UPDATED|KYB_APPROVED|KYB_REJECTED)$/,
};

/** The stat tiles' figures, over the whole log whatever the filter. */
function auditTotals(store: MockStore) {
  const now = Date.now();
  const since = (from: number) =>
    store.audit_log.filter((row) => Date.parse(row.created_at) >= from);
  const week = since(now - 7 * DAY_MS);
  return {
    all: store.audit_log.length,
    today: since(eatMidnight(now)).length,
    // Keyed as identity sends them: a totals map keeps its keys as written.
    last7Days: week.length,
    accessChanges: week.filter((row) => GROUPS.accessChanges.test(row.action)).length,
    apiClientEvents: week.filter((row) => GROUPS.apiClientEvents.test(row.action)).length,
    merchantChanges: week.filter((row) => GROUPS.merchantChanges.test(row.action)).length,
  };
}

const instant = (value: string | null) => (value === null ? null : Date.parse(value));

/** `GET /audit-logs` and `GET /audit-logs/:id`: the read-only audit log (contract → Audit log). */
export function handleAuditLogs(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants } = ctx;
  if (parts[0] !== "audit-logs") return undefined;
  if (request.method !== "GET") return envelope(422, null, "The audit log is read-only");

  if (parts.length === 2 && parts[1] === "options") {
    if (!hasPermission(grants, P.auditView)) return envelope(403);
    const distinct = (values: (string | null)[]) =>
      [...new Set(values.filter((value): value is string => Boolean(value)))].sort();
    return envelope(200, {
      actions: distinct(store.audit_log.map((row) => row.action)),
      entity_types: distinct(store.audit_log.map((row) => row.entity_type)),
    });
  }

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
    .sort(newestFirst);
  const sorted = sortedBy(rows, query, AUDIT_SORTS, newestFirst);
  if (!sorted) return envelope(422, null, "The log can't be sorted by that");
  return envelope(200, {
    ...pageOf(
      sorted.map((row) => auditView(store, row)),
      paging.page,
      paging.pageSize
    ),
    totals: auditTotals(store),
  });
}
