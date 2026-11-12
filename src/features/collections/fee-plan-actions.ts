"use server";
/**
 * Collection fee plans (spec COL-07; contract → Collection fee plans). Writes need
 * `psp.fee.manage`; plans are fixed once created (decided 2026-11-12). The fee preview asks the
 * collection service: the portal never calculates a fee (rule 6).
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  actionResult,
  apiActionResult,
  invalidInput,
  type ActionResult,
} from "@/lib/api/action-result";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { parseWholeAmount } from "@/lib/money";
import { createCollectionsApi } from "./api";
import { bandProblems, type BandInput } from "./fee-plans";
import {
  FEE_PLAN_SORT_FIELDS,
  type FeePlanListQuery,
  type FeePlanPage,
  type FeePreview,
} from "./model";

const P = PERMISSIONS;
const api = () => withSessionApi(createCollectionsApi);

async function can(code: string) {
  const session = await requireSession();
  return hasPermission(session.grants, code);
}

const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    sort: z
      .object({
        by: z.enum(Object.keys(FEE_PLAN_SORT_FIELDS) as [keyof typeof FEE_PLAN_SORT_FIELDS]),
        order: z.enum(["asc", "desc"]),
      })
      .optional(),
    status: z
      .string()
      .regex(/^[A-Z_]{0,40}$/)
      .optional(),
    currency: z
      .string()
      .regex(/^([A-Z]{3})?$/)
      .optional(),
    search: z.string().max(120).optional(),
  })
  .strict();

export async function loadFeePlansPageAction(
  query: FeePlanListQuery
): Promise<{ success: boolean; message: string; data: FeePlanPage | null }> {
  if (!(await can(P.collectionView)))
    return { success: false, message: "You can't view fee plans", data: null };
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    return { success: true, message: "OK", data: await (await api()).feePlans(parsed.data) };
  } catch {
    return { success: false, message: "Could not load fee plans. Try again.", data: null };
  }
}

const bandShape = z.object({
  minAmount: z.string(),
  maxAmount: z.string(),
  fixedFee: z.string(),
  percentBps: z.string(),
  minFee: z.string(),
  maxFee: z.string(),
});
const createInput = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Z][A-Z0-9-]{2,39}$/, "3 to 40 capitals, digits or dashes"),
  name: z
    .string()
    .trim()
    .min(3, "Use at least 3 characters")
    .max(120, "Use at most 120 characters"),
  currency: z.string().regex(/^[A-Z]{3}$/, "Choose a currency"),
  bands: z.array(bandShape).max(20, "At most 20 bands"),
  idempotencyKey: z.uuid("Refresh the page and try again"),
});

/** Typed money with separators ("1,000") as whole units; anything else is left for the rules to refuse. */
const clean = (band: BandInput): BandInput => {
  const money = (value: string, optional = false) =>
    optional && !value.trim() ? "" : (parseWholeAmount(value) ?? value);
  return {
    minAmount: money(band.minAmount),
    maxAmount: money(band.maxAmount, true),
    fixedFee: money(band.fixedFee),
    percentBps: band.percentBps.trim(),
    minFee: money(band.minFee),
    maxFee: money(band.maxFee, true),
  };
};

export async function createFeePlanAction(input: unknown): Promise<ActionResult> {
  if (!(await can(P.feeManage)))
    return actionResult(403, "Only a collections supervisor creates fee plans");
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  const value = parsed.data;
  const bands = value.bands.map(clean);
  const problems = bandProblems(bands);
  if (problems.length)
    return actionResult(
      422,
      problems.find((problem) => problem.index < 0)?.message ?? "Check the highlighted bands",
      undefined,
      Object.fromEntries(
        problems
          .filter((problem) => problem.index >= 0)
          .map((problem) => [`bands.${problem.index}.${problem.field}`, problem.message])
      )
    );
  const apiField: Record<string, string> = {
    min_amount: "minAmount",
    max_amount: "maxAmount",
    fixed_fee: "fixedFee",
    percent_bps: "percentBps",
    min_fee: "minFee",
    max_fee: "maxFee",
  };
  try {
    const reply = await (
      await api()
    ).createFeePlan(
      {
        code: value.code,
        name: value.name,
        currency: value.currency,
        bands: bands.map((band) => ({
          min_amount: band.minAmount,
          max_amount: band.maxAmount || null,
          fixed_fee: band.fixedFee,
          percent_bps: Number(band.percentBps),
          min_fee: band.minFee,
          max_fee: band.maxFee || null,
        })),
      },
      value.idempotencyKey
    );
    if (reply.success) revalidatePath("/collections/fee-plans");
    // The BFF names band fields `bands[1].percent_bps`; the form names them `bands.1.percentBps`.
    const fields = Object.fromEntries(
      (reply.errors ?? []).map((error) => {
        const match = /^bands\[(\d+)\]\.(\w+)$/.exec(error.field);
        return [
          error.field,
          match ? `bands.${match[1]}.${apiField[match[2]] ?? match[2]}` : error.field,
        ];
      })
    );
    return apiActionResult(reply, { code: "code", name: "name", currency: "currency", ...fields });
  } catch {
    return actionResult(500, "Could not create the fee plan. Try again.");
  }
}

const statusInput = z.object({
  id: z.number().int().positive(),
  status: z.enum(["ACTIVE", "DISABLED"]),
  reason: z
    .string()
    .trim()
    .min(3, "Use at least 3 characters")
    .max(255, "Use at most 255 characters"),
  updatedAt: z.string().min(1),
  idempotencyKey: z.uuid("Refresh the page and try again"),
});

export async function setFeePlanStatusAction(input: unknown): Promise<ActionResult> {
  if (!(await can(P.feeManage)))
    return actionResult(403, "Only a collections supervisor changes fee plans");
  const parsed = statusInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason");
  const value = parsed.data;
  try {
    const reply = await (
      await api()
    ).setFeePlanStatus(
      value.id,
      { status: value.status, reason: value.reason, updated_at: value.updatedAt },
      value.idempotencyKey
    );
    if (reply.success) revalidatePath("/collections/fee-plans", "layout");
    return apiActionResult(reply, { reason: "reason" });
  } catch {
    return actionResult(500, "Could not save. Try again.");
  }
}

/** The collection service's fee for an amount on a plan (rule 6: never calculated here). */
export async function previewFeeAction(
  planId: number,
  typed: string
): Promise<{ success: boolean; message: string; data: FeePreview | null }> {
  if (!(await can(P.collectionView)))
    return { success: false, message: "You can't view fee plans", data: null };
  if (!Number.isSafeInteger(planId) || planId < 1)
    return { success: false, message: "Invalid plan", data: null };
  const amount = typeof typed === "string" ? parseWholeAmount(typed, { min: BigInt(1) }) : null;
  if (!amount) return { success: false, message: "Enter a whole amount, e.g. 2,500", data: null };
  try {
    const reply = await (await api()).previewFee(planId, amount);
    return reply.ok
      ? { success: true, message: "OK", data: reply.preview }
      : { success: false, message: reply.message, data: null };
  } catch {
    return { success: false, message: "Could not get a preview. Try again.", data: null };
  }
}
