"use server";
/** Paybill messages (spec COL-03; contract → Paybill messages): read-only, `psp.collection.view`. */
import { z } from "zod";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { createCollectionsApi } from "./api";
import { MESSAGE_SORT_FIELDS, type MessageListQuery, type MessagePage } from "./model";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const code = z.string().regex(/^[A-Z_]{0,40}$/);
const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    sort: z
      .object({
        by: z.enum(Object.keys(MESSAGE_SORT_FIELDS) as [keyof typeof MESSAGE_SORT_FIELDS]),
        order: z.enum(["asc", "desc"]),
      })
      .optional(),
    paybillId: z.number().int().positive().optional(),
    stage: z.enum(["", "VALIDATION", "CONFIRMATION"]).optional(),
    decision: code.optional(),
    reasonCode: code.optional(),
    search: z.string().max(120).optional(),
    fromDay: day.optional(),
    toDay: day.optional(),
  })
  .strict();

export async function loadMessagesPageAction(
  query: MessageListQuery
): Promise<{ success: boolean; message: string; data: MessagePage | null }> {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView))
    return { success: false, message: "You can't view provider callbacks", data: null };
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    return {
      success: true,
      message: "OK",
      data: await (await withSessionApi(createCollectionsApi)).messages(parsed.data),
    };
  } catch {
    return { success: false, message: "Could not load provider callbacks. Try again.", data: null };
  }
}
