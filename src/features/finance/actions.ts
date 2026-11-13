"use server";
/** Finance reads and the freeze/unfreeze write (spec FIN-01, FIN-02, FIN-05; contract → Ledger). */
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
import { createFinanceApi } from "./api";
import {
  ACCOUNT_SORT_FIELDS,
  BALANCE_SORT_FIELDS,
  HOLD_SORT_FIELDS,
  type AccountQuery,
  type BalancePage,
  type BalanceQuery,
  type HoldPage,
  type HoldQuery,
  type LedgerAccount,
  type Page,
  type Statement,
  type StatementQuery,
} from "./model";

type Read<T> = Promise<{ success: boolean; message: string; data: T | null }>;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.number().int().positive().refine(Number.isSafeInteger);
const paging = {
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
};
const sortOf = <K extends string>(keys: readonly [K, ...K[]]) =>
  z.object({ by: z.enum(keys), order: z.enum(["asc", "desc"]) }).optional();
const code = z
  .string()
  .regex(/^[A-Z_]{0,40}$/)
  .optional();
const currency = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .optional();

/** Balances and holds open to ledger viewers and the payout team (decided 2026-11-13). */
async function can(kind: "ledger" | "money") {
  const { grants } = await requireSession();
  return (
    hasPermission(grants, PERMISSIONS.ledgerView) ||
    (kind === "money" && hasPermission(grants, PERMISSIONS.payoutView))
  );
}
const refusedRead = { success: false, message: "You can't view the ledger", data: null } as const;

const accountQuery = z
  .object({
    ...paging,
    sort: sortOf(Object.keys(ACCOUNT_SORT_FIELDS) as [keyof typeof ACCOUNT_SORT_FIELDS]),
    accountType: code,
    ownerType: code,
    currency,
    status: code,
    search: z.string().max(120).optional(),
  })
  .strict();

export async function loadAccountsPageAction(query: AccountQuery): Read<Page<LedgerAccount>> {
  if (!(await can("ledger"))) return refusedRead;
  const parsed = accountQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createFinanceApi)).accounts(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load ledger accounts. Try again.", data: null };
  }
}

const statementQuery = z
  .object({ ...paging, accountId: id, fromDay: day, toDay: day })
  .strict()
  .refine((value) => value.toDay >= value.fromDay, { path: ["toDay"] });

export async function loadStatementAction(query: StatementQuery): Read<Statement> {
  if (!(await can("ledger"))) return refusedRead;
  const parsed = statementQuery.safeParse(query);
  if (!parsed.success)
    return { success: false, message: "Choose a period: first day, then last day", data: null };
  try {
    const data = await (await withSessionApi(createFinanceApi)).statement(parsed.data);
    return data
      ? { success: true, message: "OK", data }
      : { success: false, message: "Ledger account not found", data: null };
  } catch {
    return { success: false, message: "Could not load the statement. Try again.", data: null };
  }
}

const balanceQuery = z
  .object({
    ...paging,
    sort: sortOf(Object.keys(BALANCE_SORT_FIELDS) as [keyof typeof BALANCE_SORT_FIELDS]),
    merchantId: id.optional(),
    currency,
    status: code,
    search: z.string().max(120).optional(),
  })
  .strict();

export async function loadBalancesPageAction(query: BalanceQuery): Read<BalancePage> {
  if (!(await can("money"))) return refusedRead;
  const parsed = balanceQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createFinanceApi)).balances(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load merchant balances. Try again.", data: null };
  }
}

const holdQuery = z
  .object({
    ...paging,
    sort: sortOf(Object.keys(HOLD_SORT_FIELDS) as [keyof typeof HOLD_SORT_FIELDS]),
    status: z.enum(["ACTIVE", "CAPTURED", "RELEASED"]).optional(),
    merchantId: id.optional(),
    currency,
    expired: z.boolean().optional(),
    fromDay: day.optional(),
    toDay: day.optional(),
  })
  .strict();

export async function loadHoldsPageAction(query: HoldQuery): Read<HoldPage> {
  if (!(await can("money"))) return refusedRead;
  const parsed = holdQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createFinanceApi)).holds(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load holds. Try again.", data: null };
  }
}

const statusInput = z
  .object({
    merchantId: id,
    currency: z.string().regex(/^[A-Z]{3}$/),
    action: z.enum(["FREEZE", "UNFREEZE"]),
    reason: z.string().trim().min(3).max(255),
    availableVersion: z.number().int().nonnegative(),
    reservedVersion: z.number().int().nonnegative(),
    idempotencyKey: z.string().min(8).max(200),
  })
  .strict();

/**
 * FIN-01: freeze or unfreeze a merchant's accounts in one currency (controller, with a reason).
 * Frozen accounts refuse every new entry: payouts stop and incoming money can't be credited.
 */
export async function setMerchantAccountsStatusAction(input: unknown): Promise<ActionResult> {
  const { grants } = await requireSession();
  if (!hasPermission(grants, PERMISSIONS.ledgerAdjust))
    return actionResult(403, "Only a finance controller can freeze or unfreeze accounts");
  const parsed = statusInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason of 3 to 255 characters");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createFinanceApi)
    ).setAccountsStatus(
      value.merchantId,
      value.currency,
      {
        action: value.action,
        reason: value.reason,
        available_version: value.availableVersion,
        reserved_version: value.reservedVersion,
      },
      value.idempotencyKey
    );
    if (reply.success || reply.errorCode === "STALE_VERSION")
      revalidatePath("/finance/balances", "page");
    const result = apiActionResult(reply, { reason: "reason" });
    return reply.errorCode === "STALE_VERSION"
      ? { ...result, message: `${result.message} (STALE_VERSION)` }
      : result;
  } catch {
    return actionResult(500, "Could not change the accounts. Try again.");
  }
}
