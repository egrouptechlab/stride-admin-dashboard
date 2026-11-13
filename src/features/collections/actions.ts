"use server";
/**
 * Collections reads (spec COL-01, COL-02; contract → Collections). Each checks the session and
 * `psp.collection.view`, and validates its input, before any API call; the BFF checks again.
 */
import { z } from "zod";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { createCollectionsApi } from "./api";
import {
  PAYMENT_SORT_FIELDS,
  REQUEST_SORT_FIELDS,
  type PaymentListQuery,
  type ReferenceDetail,
  type RequestListQuery,
  type RequestPage,
  type PaymentPage,
  type PushListQuery,
  type PushPage,
  PUSH_SORT_FIELDS,
} from "./model";
import { groupReference, parseReference } from "./reference";

const sortOf = <K extends string>(keys: readonly [K, ...K[]]) =>
  z.object({ by: z.enum(keys), order: z.enum(["asc", "desc"]) }).optional();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const common = {
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
  status: z
    .string()
    .regex(/^[A-Z_]{0,40}$/)
    .optional(),
  paybillId: z.number().int().positive().optional(),
  search: z.string().max(120).optional(),
  fromDay: day.optional(),
  toDay: day.optional(),
};
const pushQuery = z
  .object({
    ...common,
    sort: sortOf(Object.keys(PUSH_SORT_FIELDS) as [keyof typeof PUSH_SORT_FIELDS]),
    merchantId: z.number().int().positive().optional(),
    resultCode: z
      .string()
      .regex(/^[A-Za-z0-9_.-]{1,40}$/)
      .optional(),
  })
  .strict();
const requestQuery = z
  .object({
    ...common,
    sort: sortOf(Object.keys(REQUEST_SORT_FIELDS) as [keyof typeof REQUEST_SORT_FIELDS]),
  })
  .strict();
const paymentQuery = z
  .object({
    ...common,
    sort: sortOf(Object.keys(PAYMENT_SORT_FIELDS) as [keyof typeof PAYMENT_SORT_FIELDS]),
    merchantId: z.number().int().positive().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    source: z.enum(["", "PUSH", "C2B"]).optional(),
    posted: z.enum(["", "yes", "no"]).optional(),
  })
  .strict();

const refused = { success: false, message: "You can't view collections", data: null } as const;

async function canView() {
  const session = await requireSession();
  return hasPermission(session.grants, PERMISSIONS.collectionView);
}

export async function loadRequestsPageAction(
  query: RequestListQuery
): Promise<{ success: boolean; message: string; data: RequestPage | null }> {
  if (!(await canView())) return refused;
  const parsed = requestQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createCollectionsApi)).requests(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load payment requests. Try again.", data: null };
  }
}

export async function loadPaymentsPageAction(
  query: PaymentListQuery
): Promise<{ success: boolean; message: string; data: PaymentPage | null }> {
  if (!(await canView())) return refused;
  const parsed = paymentQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createCollectionsApi)).payments(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load received payments. Try again.", data: null };
  }
}

/**
 * COL-02: a code as the customer typed it, on one paybill. The portal strips separators and checks
 * the shape and the Damm digit before any search ("Invalid reference" otherwise).
 */
export async function lookupReferenceAction(
  paybillId: number,
  typed: string
): Promise<{ success: boolean; message: string; data: ReferenceDetail | null }> {
  if (!(await canView())) return refused;
  if (!Number.isSafeInteger(paybillId) || paybillId < 1)
    return { success: false, message: "Choose the paybill", data: null };
  const parsed = parseReference(typeof typed === "string" ? typed.slice(0, 40) : "");
  if (!parsed.ok) return { success: false, message: parsed.message, data: null };
  try {
    const api = await withSessionApi(createCollectionsApi);
    const found = await api.reference(paybillId, parsed.code);
    if (found) return { success: true, message: "OK", data: found };
    const paybill = (await api.options()).paybills.find((row) => row.id === paybillId);
    return {
      success: false,
      message: `No reference ${groupReference(parsed.code)} on paybill ${paybill?.shortcode ?? paybillId}`,
      data: null,
    };
  } catch {
    return { success: false, message: "Could not look the reference up. Try again.", data: null };
  }
}

/** STK pushes (contract → STK pushes): one page, filtered, with its money cards. */
export async function loadPushesPageAction(
  query: PushListQuery
): Promise<{ success: boolean; message: string; data: PushPage | null }> {
  if (!(await canView())) return refused;
  const parsed = pushQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createCollectionsApi)).pushes(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load STK pushes. Try again.", data: null };
  }
}
