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
import { createPayoutsApi } from "./api";
import type {
  PayoutRoutePage,
  PayoutRoutePreview,
  PayoutRoutePreviewInput,
  PayoutRoutingOptions,
} from "./model";

async function permitted() {
  const session = await requireSession();
  return hasPermission(session.grants, PERMISSIONS.routeManage);
}

const routeId = z.number().int().positive().refine(Number.isSafeInteger);
const referenceCode = z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/);
const wholeAmount = z
  .string()
  .max(13)
  .regex(/^[1-9]\d*$/, "Enter a whole amount of at least 1");
const routeFields = {
  countryCode: z.string().regex(/^[A-Z]{2}$/),
  destinationType: referenceCode,
  rail: referenceCode,
  destinationProviderId: routeId.nullable(),
  payoutAccountId: routeId,
  minAmount: wholeAmount,
  maxAmount: wholeAmount,
  priority: z.number().int().min(0).max(65_535),
  active: z.boolean(),
};
const routeBody = z.object(routeFields).strict();
const validAmountBand = (
  value: { minAmount: string; maxAmount: string },
  context: z.RefinementCtx
) => {
  if (!/^[1-9]\d*$/.test(value.minAmount) || !/^[1-9]\d*$/.test(value.maxAmount)) return;
  if (BigInt(value.maxAmount) < BigInt(value.minAmount)) {
    context.addIssue({
      code: "custom",
      path: ["maxAmount"],
      message: "Maximum must be at least minimum",
    });
  }
};
const createRouteInput = routeBody
  .extend({ idempotencyKey: z.string().min(8).max(200) })
  .superRefine(validAmountBand);
const updateRouteInput = routeBody
  .extend({
    id: routeId,
    version: z.string().min(1).max(200),
    idempotencyKey: z.string().min(8).max(200),
  })
  .superRefine(validAmountBand);
const previewInput = z
  .object({
    countryCode: z.string().regex(/^[A-Z]{2}$/),
    destinationType: referenceCode,
    destinationProviderId: routeId.nullable(),
    amount: wholeAmount,
  })
  .strict();
const statusInput = z
  .object({
    id: routeId,
    status: z.enum(["ACTIVE", "DISABLED"]),
    reason: z.string().trim().min(3).max(255),
    version: z.string().min(1).max(200),
    idempotencyKey: z.string().min(8).max(200),
  })
  .strict();

export async function loadPayoutRoutesAction(): Promise<{
  success: boolean;
  message: string;
  data: PayoutRoutePage | null;
}> {
  if (!(await permitted()))
    return { success: false, message: "You can't manage payout routes", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).payoutRoutes();
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Payout routes could not be loaded. Try again.", data: null };
  }
}

export async function loadPayoutRoutingOptionsAction(): Promise<{
  success: boolean;
  message: string;
  data: PayoutRoutingOptions | null;
}> {
  if (!(await permitted()))
    return { success: false, message: "You can't manage payout routes", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).payoutRoutingOptions();
    return { success: true, message: "OK", data };
  } catch {
    return {
      success: false,
      message: "Payout routing options could not be loaded. Try again.",
      data: null,
    };
  }
}

export async function previewPayoutRouteAction(input: unknown): Promise<{
  resultCode?: number;
  success: boolean;
  message: string;
  data: PayoutRoutePreview | null;
}> {
  if (!(await permitted()))
    return {
      resultCode: 403,
      success: false,
      message: "You can't manage payout routes",
      data: null,
    };
  const parsed = previewInput.safeParse(input);
  if (!parsed.success) return { success: false, message: "Check the route preview", data: null };
  try {
    const body: PayoutRoutePreviewInput = {
      country_code: parsed.data.countryCode,
      destination_type: parsed.data.destinationType,
      destination_provider_id: parsed.data.destinationProviderId,
      amount: parsed.data.amount,
    };
    const data = await (await withSessionApi(createPayoutsApi)).previewPayoutRoute(body);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Route preview could not be loaded. Try again.", data: null };
  }
}

export async function createPayoutRouteAction(input: unknown): Promise<ActionResult> {
  if (!(await permitted())) return actionResult(403, "Only a payout operator can manage routes");
  const parsed = createRouteInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the route details");
  const { idempotencyKey, ...value } = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).createPayoutRoute(
      {
        country_code: value.countryCode,
        destination_type: value.destinationType,
        rail: value.rail,
        destination_provider_id: value.destinationProviderId,
        payout_account_id: value.payoutAccountId,
        min_amount: value.minAmount,
        max_amount: value.maxAmount,
        priority: value.priority,
        active: value.active,
      },
      idempotencyKey
    );
    if (reply.success) revalidateRoutes();
    return apiActionResult(reply, {
      country_code: "countryCode",
      destination_type: "destinationType",
      destination_provider_id: "destinationProviderId",
      payout_account_id: "payoutAccountId",
      min_amount: "minAmount",
      max_amount: "maxAmount",
    });
  } catch {
    return actionResult(500, "Could not save the route. Try again.");
  }
}

export async function updatePayoutRouteAction(input: unknown): Promise<ActionResult> {
  if (!(await permitted())) return actionResult(403, "Only a payout operator can manage routes");
  const parsed = updateRouteInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the route details");
  const { id, version, idempotencyKey, ...value } = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).updatePayoutRoute(
      id,
      {
        country_code: value.countryCode,
        destination_type: value.destinationType,
        rail: value.rail,
        destination_provider_id: value.destinationProviderId,
        payout_account_id: value.payoutAccountId,
        min_amount: value.minAmount,
        max_amount: value.maxAmount,
        priority: value.priority,
        active: value.active,
        version,
      },
      idempotencyKey
    );
    if (reply.success || reply.errorCode === "STALE_VERSION") revalidateRoutes();
    const result = apiActionResult(reply, {
      country_code: "countryCode",
      destination_type: "destinationType",
      destination_provider_id: "destinationProviderId",
      payout_account_id: "payoutAccountId",
      min_amount: "minAmount",
      max_amount: "maxAmount",
    });
    return reply.errorCode === "STALE_VERSION"
      ? { ...result, message: `${result.message} (STALE_VERSION)` }
      : result;
  } catch {
    return actionResult(500, "Could not save the route. Try again.");
  }
}

export async function setPayoutFundingAccountStatusAction(input: unknown): Promise<ActionResult> {
  if (!(await permitted()))
    return actionResult(403, "Only a payout operator can change funding-account status");
  const parsed = statusInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the status change");
  const { id, status, reason, version, idempotencyKey } = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).updateFundingAccountStatus(id, { status, reason, version }, idempotencyKey);
    if (reply.success || reply.errorCode === "STALE_VERSION") {
      revalidateRoutes();
      revalidatePath("/payouts/float", "page");
    }
    const result = apiActionResult(reply, { status: "status", reason: "reason" });
    return reply.errorCode === "STALE_VERSION"
      ? { ...result, message: `${result.message} (STALE_VERSION)` }
      : result;
  } catch {
    return actionResult(500, "Could not update the funding account. Try again.");
  }
}

export async function setPayoutProviderStatusAction(input: unknown): Promise<ActionResult> {
  if (!(await permitted()))
    return actionResult(403, "Only a payout operator can change provider status");
  const parsed = statusInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the status change");
  const { id, status, reason, version, idempotencyKey } = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).updatePayoutProviderStatus(id, { status, reason, version }, idempotencyKey);
    if (reply.success || reply.errorCode === "STALE_VERSION") revalidateRoutes();
    const result = apiActionResult(reply, { status: "status", reason: "reason" });
    return reply.errorCode === "STALE_VERSION"
      ? { ...result, message: `${result.message} (STALE_VERSION)` }
      : result;
  } catch {
    return actionResult(500, "Could not update the provider. Try again.");
  }
}

function revalidateRoutes() {
  revalidatePath("/payouts/routes", "page");
}
