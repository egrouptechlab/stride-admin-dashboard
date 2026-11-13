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
import { createPayoutsApi } from "./api";
import type { FundingAccounts, FundingBalanceHistoryItem } from "./model";

async function permitted(permission: string) {
  const session = await requireSession();
  return hasPermission(session.grants, permission);
}

export async function loadFundingAccountsAction(): Promise<{
  success: boolean;
  message: string;
  data: FundingAccounts | null;
}> {
  if (!(await permitted(PERMISSIONS.payoutView)))
    return { success: false, message: "You can't view payouts", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).fundingAccounts();
    return { success: true, message: "OK", data };
  } catch {
    return {
      success: false,
      message: "Funding accounts could not be loaded. Try again.",
      data: null,
    };
  }
}

const accountId = z.number().int().positive().refine(Number.isSafeInteger);

export async function loadFundingAccountBalancesAction(id: number): Promise<{
  success: boolean;
  message: string;
  data: FundingBalanceHistoryItem[] | null;
}> {
  if (!(await permitted(PERMISSIONS.payoutView)))
    return { success: false, message: "You can't view payouts", data: null };
  const parsed = accountId.safeParse(id);
  if (!parsed.success) return { success: false, message: "Funding account not found", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).fundingAccountBalances(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return {
      success: false,
      message: "Balance history could not be loaded. Try again.",
      data: null,
    };
  }
}

const queryInput = z
  .object({
    id: accountId,
    idempotencyKey: z.string().min(8).max(200),
  })
  .strict();

export async function queryFundingAccountBalanceAction(input: unknown): Promise<ActionResult> {
  if (!(await permitted(PERMISSIONS.payoutStatusQuery)))
    return actionResult(403, "Only the payout team can request a balance query");
  const parsed = queryInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the balance query");
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).queryFundingAccountBalance(parsed.data.id, parsed.data.idempotencyKey);
    if (reply.success) revalidateFloat();
    return apiActionResult(reply, {});
  } catch {
    return actionResult(500, "Could not reach the payout service. Try again.");
  }
}

const MAX_THRESHOLD = BigInt("9999999999999");
const thresholdValue = z
  .string()
  .max(20)
  .transform((value, context) => {
    const normalized = parseWholeAmount(value);
    if (normalized === null || BigInt(normalized) > MAX_THRESHOLD) {
      context.addIssue({
        code: "custom",
        message: "Enter a non-negative whole amount within the supported range",
      });
      return z.NEVER;
    }
    return normalized;
  });

const thresholdInput = z
  .object({
    id: accountId,
    lowBalanceThreshold: thresholdValue,
    version: z.string().min(1).max(200),
    idempotencyKey: z.string().min(8).max(200),
  })
  .strict();

export async function setFundingAccountThresholdAction(input: unknown): Promise<ActionResult> {
  if (!(await permitted(PERMISSIONS.routeManage)))
    return actionResult(403, "Only a payout operator can change the threshold");
  const parsed = thresholdInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the low-balance threshold");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).setFundingAccountThreshold(
      value.id,
      { low_balance_threshold: value.lowBalanceThreshold, version: value.version },
      value.idempotencyKey
    );
    if (reply.success || reply.errorCode === "STALE_VERSION") revalidateFloat();
    const result = apiActionResult(reply, { low_balance_threshold: "lowBalanceThreshold" });
    return reply.errorCode === "STALE_VERSION"
      ? { ...result, message: `${result.message} (STALE_VERSION)` }
      : result;
  } catch {
    return actionResult(500, "Could not save the threshold. Try again.");
  }
}

function revalidateFloat() {
  revalidatePath("/payouts/float", "page");
}
