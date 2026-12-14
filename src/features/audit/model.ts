/** View models for the audit log and History tabs (spec X-05), shared by server and client. */
import type { SortState } from "@/components/data-table/sorting";
import { titleCase } from "@/lib/format";

export interface AuditEntryView {
  id: number;
  userId: number | null;
  /** Who acted: a signed-in user, a merchant's API client, or the system itself. */
  actorType: "USER" | "API_CLIENT" | "SYSTEM" | null;
  /** The person who acted, or null for a system or API-client change. */
  userName: string | null;
  apiClientId: number | null;
  apiClientName: string | null;
  organisationId: number | null;
  organisationName: string | null;
  channel: string | null;
  action: string;
  entityType: string | null;
  entityId: number | null;
  /** As stored: contact and ID numbers already masked, secrets never present. */
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface AuditPage {
  items: AuditEntryView[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  /** Over the whole log, for the stat tiles. */
  totals: {
    all: number;
    today: number;
    last7Days: number;
    /** Over the last seven days; absent from an identity that predates the attention cards. */
    accessChanges?: number;
    apiClientEvents?: number;
    merchantChanges?: number;
  };
}

/** The filter choices the log can offer (`GET /audit-logs/options`). */
export interface AuditOptions {
  actions: string[];
  entityTypes: string[];
}

/** Table column → the API field it sorts by (contract → Audit log). */
export const AUDIT_SORT_FIELDS = { when: "created_at", action: "action" } as const;

export interface AuditListQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  userId?: number;
  action?: string;
  entityType?: string;
  entityId?: number;
  /** EAT calendar days, `YYYY-MM-DD`, both inclusive. */
  fromDay?: string;
  toDay?: string;
}

/** The action filter's choices when `/audit-logs/options` can't be read. */
export const AUDIT_ACTIONS = [
  "LOGIN_SUCCESS",
  "LOGIN_FAILED",
  "STAFF_CREATED",
  "STAFF_UPDATED",
  "STAFF_STATUS_CHANGED",
  "STAFF_ROLE_ASSIGNED",
  "STAFF_ROLE_REMOVED",
  "CHANNEL_BLOCKED",
  "CHANNEL_UNBLOCKED",
] as const;

/** Who a row names as its actor: the person, else the API client, else the system. */
export const actorLabel = (row: Pick<AuditEntryView, "userName" | "apiClientName">) =>
  row.userName ?? (row.apiClientName ? `API client ${row.apiClientName}` : "System");

/** "STAFF_ROLE_ASSIGNED" → "User role assigned": the screens say "user", never "staff". */
/** Acronyms the action codes spell as words: "API_CLIENT_REVOKED" reads "API client revoked". */
const ACRONYMS = /\b(Api|Kyb|Psp|Id|Pin|Kra)\b/gi;

export const actionLabel = (action: string) =>
  titleCase(action)
    .replace(/\bStaff\b/g, "User")
    .replace(ACRONYMS, (word) => word.toUpperCase());

/** "user_account" → "User"; other entity types read as words. */
export const entityLabel = (type: string | null) =>
  type === "user_account" ? "User" : type ? titleCase(type) : "—";
