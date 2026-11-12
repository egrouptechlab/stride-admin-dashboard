/** View models for the audit log and History tabs (spec X-05), shared by server and client. */
import type { SortState } from "@/components/data-table/sorting";
import { titleCase } from "@/lib/format";

export interface AuditEntryView {
  id: number;
  userId: number | null;
  /** The staff member who acted, or null for a system or API-client change. */
  userName: string | null;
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
  totals: { all: number; today: number; last7Days: number; failedLogins7Days: number };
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

/** The actions the back office records today, for the filter. The BFF may add more. */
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

/** "STAFF_ROLE_ASSIGNED" → "Staff role assigned". */
export const actionLabel = (action: string) => titleCase(action);

/** "user_account" → "Staff account"; other entity types read as words. */
export const entityLabel = (type: string | null) =>
  type === "user_account" ? "Staff account" : type ? titleCase(type) : "—";
