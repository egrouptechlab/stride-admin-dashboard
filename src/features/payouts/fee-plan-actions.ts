"use server";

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
import { bandProblems, type BandInput } from "@/features/collections/fee-plans";
import { createPayoutsApi } from "./api";
import {
  PAYOUT_FEE_PLAN_SORT_FIELDS,
  type PayoutFeePlanListQuery,
  type PayoutFeePlanPage,
  type PayoutFeePreview,
} from "./model";

const P = PERMISSIONS;
const api = () => withSessionApi(createPayoutsApi);

async function canManage() {
  const session = await requireSession();
  return hasPermission(session.grants, P.payoutFeeManage);
}

const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    sort: z
      .object({
        by: z.enum(
          Object.keys(PAYOUT_FEE_PLAN_SORT_FIELDS) as [keyof typeof PAYOUT_FEE_PLAN_SORT_FIELDS]
        ),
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

export async function loadPayoutFeePlansPageAction(
  query: PayoutFeePlanListQuery
): Promise<{ success: boolean; message: string; data: PayoutFeePlanPage | null }> {
  if (!(await canManage()))
    return { success: false, message: "You can't manage payout fee plans", data: null };
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    return {
      success: true,
      message: "OK",
      data: await (await api()).payoutFeePlans(parsed.data),
    };
  } catch {
    return {
      success: false,
      message: "Could not load payout fee plans. Try again.",
      data: null,
    };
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
  roundingMode: z.string().regex(/^(HALF_UP|UP|DOWN)$/, "Choose HALF_UP, UP or DOWN"),
  bands: z.array(bandShape).max(20, "At most 20 bands"),
  idempotencyKey: z.uuid("Refresh the page and try again"),
});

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

const apiField: Record<string, string> = {
  min_amount: "minAmount",
  max_amount: "maxAmount",
  fixed_fee: "fixedFee",
  percent_bps: "percentBps",
  min_fee: "minFee",
  max_fee: "maxFee",
};

export async function createPayoutFeePlanAction(input: unknown): Promise<ActionResult> {
  if (!(await canManage()))
    return actionResult(403, "Only payout approvers manage payout fee plans");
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
  const body = {
    code: value.code,
    name: value.name,
    currency: value.currency,
    rounding_mode: value.roundingMode,
    bands: bands.map((band) => ({
      min_amount: band.minAmount,
      max_amount: band.maxAmount || null,
      fixed_fee: band.fixedFee,
      percent_bps: Number(band.percentBps),
      min_fee: band.minFee,
      max_fee: band.maxFee || null,
    })),
  };
  try {
    const reply = await (await api()).createPayoutFeePlan(body, value.idempotencyKey);
    if (reply.success) revalidatePath("/payouts/fee-plans");
    const fields = Object.fromEntries(
      (reply.errors ?? []).map((error) => {
        const match = /^bands\[(\d+)\]\.(\w+)$/.exec(error.field);
        return [
          error.field,
          match ? `bands.${match[1]}.${apiField[match[2]] ?? match[2]}` : error.field,
        ];
      })
    );
    return apiActionResult(reply, {
      code: "code",
      name: "name",
      currency: "currency",
      rounding_mode: "roundingMode",
      ...fields,
    });
  } catch {
    return actionResult(500, "Could not create the payout fee plan. Try again.");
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

export async function setPayoutFeePlanStatusAction(input: unknown): Promise<ActionResult> {
  if (!(await canManage()))
    return actionResult(403, "Only payout approvers change payout fee plans");
  const parsed = statusInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason");
  const value = parsed.data;
  try {
    const reply = await (
      await api()
    ).setPayoutFeePlanStatus(
      value.id,
      { status: value.status, reason: value.reason, updated_at: value.updatedAt },
      value.idempotencyKey
    );
    if (reply.success) {
      revalidatePath("/payouts/fee-plans", "layout");
      revalidatePath(`/payouts/fee-plans/${value.id}`);
      revalidatePath("/onboarding/merchants/[id]", "page");
    }
    return apiActionResult(reply, { reason: "reason" });
  } catch {
    return actionResult(500, "Could not save the payout fee plan. Try again.");
  }
}

export async function previewPayoutFeePlanAction(
  planId: number,
  typed: string
): Promise<{ success: boolean; message: string; data: PayoutFeePreview | null }> {
  if (!(await canManage()))
    return { success: false, message: "You can't manage payout fee plans", data: null };
  if (!Number.isSafeInteger(planId) || planId < 1)
    return { success: false, message: "Invalid plan", data: null };
  const amount = typeof typed === "string" ? parseWholeAmount(typed, { min: BigInt(1) }) : null;
  if (!amount) return { success: false, message: "Enter a whole amount, e.g. 2,500", data: null };
  try {
    const reply = await (await api()).previewPayoutFeePlan(planId, amount);
    if (reply.ok) return { success: true, message: "OK", data: reply.preview };
    return {
      success: false,
      message: reply.errorCode ? `${reply.message} (${reply.errorCode})` : reply.message,
      data: null,
    };
  } catch {
    return { success: false, message: "Could not get a preview. Try again.", data: null };
  }
}
