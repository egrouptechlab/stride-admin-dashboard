"use server";
/**
 * Finance reports, reloaded when a screen's filters, page or period change. Read-only: each
 * action checks the viewer's permission before any call, checks the input, and returns the
 * service's data or what it answered.
 */
import { z } from "zod";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasAnyPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { financeReportsApi, type ServiceRead } from "./api";
import {
  ACCOUNT_SORTS,
  BALANCE_SORTS,
  FINDING_STATUSES,
  HOLD_STATUSES,
  MAX_PAGE_SIZE,
  periodProblem,
  type AccountStatement,
  type AccountRow,
  type DayRange,
  type EntryRow,
  type EntryTotals,
  type FinanceDashboard,
  type FindingRow,
  type HoldsReport,
  type MerchantBalancesReport,
  type ReportPage,
  type RevenueReport,
  type ServiceError,
  type WalletPaymentsReport,
  type WalletSummaryReport,
} from "./model";
import { PLATFORM_PAYMENT_STATUSES } from "../platform-payments";
import { WALLET_STATUSES } from "../wallets/model";

export type ReportReply<T> =
  { success: true; data: T } | { success: false; message: string; error?: ServiceError };

/** Ledger viewers read every report; payout viewers also read balances and holds. */
const LEDGER = [PERMISSIONS.ledgerView] as const;
const BALANCES = [PERMISSIONS.ledgerView, PERMISSIONS.payoutView] as const;

async function allowed(codes: readonly string[]) {
  const session = await requireSession();
  return hasAnyPermission(session.grants, codes);
}

const day = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]);
const filter = (max: number) => z.string().trim().max(max);
const digits = z.union([
  z.literal(""),
  z
    .string()
    .trim()
    .regex(/^\d{1,18}$/, "Use digits only"),
]);
const paged = {
  page: z.number().int().min(1).max(100_000),
  pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE),
};
const range = { fromDay: day, toDay: day };

/** A list's date filter: both days or neither, and a period the service accepts. */
const optionalRange = <T extends DayRange>(value: T, ctx: z.RefinementCtx) => {
  if (!value.fromDay && !value.toDay) return;
  const problem = periodProblem(value);
  if (problem) ctx.addIssue({ code: "custom", message: problem, path: ["toDay"] });
};
const requiredRange = <T extends DayRange>(value: T, ctx: z.RefinementCtx) => {
  const problem = periodProblem(value);
  if (problem) ctx.addIssue({ code: "custom", message: problem, path: ["toDay"] });
};

const periodSchema = z.object(range).superRefine(requiredRange);
const accountsSchema = z.object({
  ...paged,
  accountType: filter(40),
  ownerType: filter(40),
  ownerRef: filter(40),
  currency: filter(3),
  status: filter(20),
  sort: z.enum(ACCOUNT_SORTS),
});
const statementSchema = z
  .object({ ...paged, ...range, accountId: z.number().int().positive() })
  .superRefine(requiredRange);
const entriesSchema = z
  .object({
    ...paged,
    ...range,
    sourceReference: filter(120),
    entryType: filter(40),
    currency: filter(3),
  })
  .superRefine(optionalRange);
const entryTotalsSchema = z
  .object({
    ...range,
    sourceReference: filter(120),
    entryType: filter(40),
    currency: filter(3),
  })
  .superRefine(optionalRange);
const holdsSchema = z
  .object({
    ...paged,
    ...range,
    status: z.enum(HOLD_STATUSES),
    holdKind: filter(40),
    organisationId: digits,
    currency: filter(3),
    forwardStatus: filter(20),
  })
  .superRefine(optionalRange);
const balancesSchema = z.object({
  ...paged,
  organisationId: digits,
  currency: filter(3),
  status: filter(20),
  sort: z.enum(BALANCE_SORTS),
});
const findingsSchema = z.object({
  ...paged,
  status: z.enum(FINDING_STATUSES),
  rule: filter(40),
  accountId: digits,
});

const walletSummarySchema = z
  .object({
    ...paged,
    ...range,
    ownerId: filter(100),
    purposeCode: filter(64),
    currency: filter(3),
    status: z.enum(["", ...WALLET_STATUSES]),
  })
  .superRefine(requiredRange);
const walletPaymentsSchema = z
  .object({
    ...paged,
    ...range,
    walletId: filter(64),
    ownerId: filter(100),
    currency: filter(3),
    status: z.enum(["", ...PLATFORM_PAYMENT_STATUSES]),
  })
  .superRefine(requiredRange);

const reply = <T>(result: ServiceRead<T>): ReportReply<T> =>
  result.ok
    ? { success: true, data: result.data }
    : { success: false, message: result.error.message, error: result.error };

/**
 * The shared steps: permission first (no call without it), then the input, then the service.
 * A transport failure that escapes `read` becomes a plain message, never a thrown error.
 */
async function run<S extends z.ZodType, T>(
  codes: readonly string[],
  refusal: string,
  schema: S,
  input: unknown,
  call: (
    api: Awaited<ReturnType<typeof financeReportsApi>>,
    value: z.output<S>
  ) => Promise<ServiceRead<T>>
): Promise<ReportReply<T>> {
  if (!(await allowed(codes))) return { success: false, message: refusal };
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    return { success: false, message: parsed.error.issues[0]?.message ?? "Check the filters" };
  try {
    return reply(await call(await financeReportsApi(), parsed.data));
  } catch {
    return { success: false, message: "Could not reach the finance service. Try again." };
  }
}

export async function loadFinanceDashboardAction(
  input: unknown
): Promise<ReportReply<FinanceDashboard>> {
  return run(LEDGER, "You can't view the finance dashboard", periodSchema, input, (api, value) =>
    api.dashboard(value)
  );
}

export async function loadRevenueAction(input: unknown): Promise<ReportReply<RevenueReport>> {
  return run(LEDGER, "You can't view revenue", periodSchema, input, (api, value) =>
    api.revenue(value)
  );
}

export async function loadAccountsAction(
  input: unknown
): Promise<ReportReply<ReportPage<AccountRow>>> {
  return run(LEDGER, "You can't view ledger accounts", accountsSchema, input, (api, value) =>
    api.accounts(value)
  );
}

export async function loadStatementAction(input: unknown): Promise<ReportReply<AccountStatement>> {
  return run(LEDGER, "You can't view statements", statementSchema, input, (api, value) =>
    api.statement(value)
  );
}

export async function loadEntriesAction(
  input: unknown
): Promise<ReportReply<ReportPage<EntryRow>>> {
  return run(LEDGER, "You can't view journal entries", entriesSchema, input, (api, value) =>
    api.entries(value)
  );
}

export async function loadEntryTotalsAction(input: unknown): Promise<ReportReply<EntryTotals>> {
  return run(LEDGER, "You can't view journal entries", entryTotalsSchema, input, (api, value) =>
    api.entryTotals(value)
  );
}

export async function loadHoldsAction(input: unknown): Promise<ReportReply<HoldsReport>> {
  return run(BALANCES, "You can't view holds", holdsSchema, input, (api, value) =>
    api.holds(value)
  );
}

export async function loadMerchantBalancesAction(
  input: unknown
): Promise<ReportReply<MerchantBalancesReport>> {
  return run(BALANCES, "You can't view merchant balances", balancesSchema, input, (api, value) =>
    api.merchantBalances(value)
  );
}

export async function loadFindingsAction(
  input: unknown
): Promise<ReportReply<ReportPage<FindingRow>>> {
  return run(LEDGER, "You can't view reconcile findings", findingsSchema, input, (api, value) =>
    api.findings(value)
  );
}

export async function loadWalletSummaryAction(
  input: unknown
): Promise<ReportReply<WalletSummaryReport>> {
  return run(LEDGER, "You can't view wallet reports", walletSummarySchema, input, (api, value) =>
    api.walletSummary(value)
  );
}

export async function loadWalletPaymentsAction(
  input: unknown
): Promise<ReportReply<WalletPaymentsReport>> {
  return run(LEDGER, "You can't view wallet reports", walletPaymentsSchema, input, (api, value) =>
    api.walletPayments(value)
  );
}
