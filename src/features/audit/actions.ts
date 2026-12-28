"use server";
/**
 * The audit log (`backoffice.audit.view`) and History tabs (spec X-05). A History tab reads one record's
 * rows with the record page's own permission; the BFF decides which permission covers which
 * entity, so the action only needs a session for that read.
 */
import type { ListResult } from "@/lib/api/list";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { createAuditApi } from "./api";
import type { AuditEntryView, AuditListQuery } from "./model";

export async function loadAuditPageAction(
  query: AuditListQuery
): Promise<ListResult<AuditEntryView>> {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.auditView))
    return { success: false, message: "You can't view the audit log", data: null };
  try {
    return {
      success: true,
      message: "OK",
      data: await (await withSessionApi(createAuditApi)).list(query),
    };
  } catch {
    return {
      success: false,
      message: "Could not load the audit log. Check the dates and try again.",
      data: null,
    };
  }
}

export async function loadHistoryAction(
  entityType: string,
  entityId: number
): Promise<{ success: boolean; message: string; data: AuditEntryView[] | null }> {
  await requireSession();
  if (!/^[a-z_]{2,40}$/.test(entityType) || !Number.isSafeInteger(entityId) || entityId < 1)
    return { success: false, message: "Invalid record", data: null };
  try {
    const rows = await (await withSessionApi(createAuditApi)).history(entityType, entityId);
    return { success: true, message: "OK", data: rows };
  } catch {
    return { success: false, message: "Could not load the history", data: null };
  }
}
