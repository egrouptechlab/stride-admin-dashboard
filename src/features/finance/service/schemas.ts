/**
 * finance-service report payloads (`/reports/**`), parsed as the Java records define them. Money
 * is a decimal string (`"12500.00"`), never a JSON number; boxed Java fields (`Long`, `Instant`,
 * nested records) may be null; enum values stay strings, so a new value never breaks a screen.
 */
import { z } from "zod";
import type {
  AccountRow,
  AccountStatement,
  EntryDetail,
  EntryRow,
  FinanceDashboard,
  FindingRow,
  FloatPosition,
  HoldRow,
  HoldsReport,
  LedgerControls,
  LedgerHealth,
  MerchantBalanceRow,
  MerchantBalancesReport,
  ReportPage,
  RevenueReport,
} from "./model";

/** An exact amount as the service writes it: a decimal string, never rounded on the way. */
export const amount = z.string().regex(/^-?\d+(\.\d+)?$/, "not a decimal amount");
const nullableAmount = amount.nullish().transform((value) => value ?? null);
const text = z
  .string()
  .nullish()
  .transform((value) => value ?? null);
const id = z.number().int();
const nullableId = id.nullish().transform((value) => value ?? null);
const time = text;

const currencyAmount = z.object({ currency: z.string(), amount });

const page = <T extends z.ZodType>(record: T) =>
  z.object({
    records: z.array(record),
    pageNumber: z.number().int(),
    pageSize: z.number().int(),
    totalRecords: z.number().int(),
    totalPages: z.number().int(),
  });

const counts = z.record(z.string(), z.number().int());

export const accountRowSchema: z.ZodType<AccountRow> = z.object({
  accountId: id,
  accountName: z.string(),
  accountType: z.string(),
  ownerType: z.string(),
  ownerRef: text,
  ownerName: text,
  currency: z.string(),
  balanceIncreasesOn: z.string(),
  balance: amount,
  status: z.string(),
  updatedAt: time,
  lastEntryAt: time,
  entryCount: nullableId,
});

export const accountPageSchema: z.ZodType<ReportPage<AccountRow>> = page(accountRowSchema);

export const statementSchema: z.ZodType<AccountStatement> = z.object({
  account: accountRowSchema,
  from: z.string(),
  to: z.string(),
  openingBalance: amount,
  closingBalance: amount,
  lines: page(
    z.object({
      journalLineId: id,
      journalEntryId: id,
      entryType: z.string(),
      createdAt: time,
      businessDate: text,
      sourceSystem: text,
      sourceReference: text,
      debit: amount,
      credit: amount,
      balanceAfter: amount,
    })
  ),
});

const entryRowSchema: z.ZodType<EntryRow> = z.object({
  journalEntryId: id,
  postingKey: text,
  entryType: z.string(),
  sourceSystem: text,
  sourceReference: text,
  currency: z.string(),
  totalAmount: amount,
  createdAt: time,
  createdBy: text,
  reversesEntryId: nullableId,
  description: text,
});

export const entryPageSchema: z.ZodType<ReportPage<EntryRow>> = page(entryRowSchema);

export const entryDetailSchema: z.ZodType<EntryDetail> = z.object({
  entry: entryRowSchema,
  businessDate: text,
  periodId: nullableId,
  reversedByEntryId: nullableId,
  inboxEvent: z
    .object({ sourceSystem: text, eventType: text, transportEventId: text })
    .nullish()
    .transform((value) => value ?? null),
  lines: z.array(
    z.object({
      journalLineId: id,
      account: z.object({
        accountId: id,
        accountName: z.string(),
        accountType: z.string(),
        ownerType: text,
        ownerRef: text,
        ownerName: text,
      }),
      debit: amount,
      credit: amount,
      balanceAfter: amount,
      chargeAllocations: z
        .array(
          z.object({
            chargeTypeId: id,
            chargeTypeName: text,
            ledgerAccountCode: text,
            payeeRef: text,
            paidBy: text,
            amount,
          })
        )
        .nullish()
        .transform((value) => value ?? []),
    })
  ),
});

const holdRowSchema: z.ZodType<HoldRow> = z.object({
  payoutHoldId: id,
  holdKind: z.string(),
  payoutPublicId: text,
  organisationId: nullableId,
  payoutMerchantId: nullableId,
  payoutAccountId: nullableId,
  currency: z.string(),
  amount,
  status: z.string(),
  forwardStatus: text,
  forwardTries: z
    .number()
    .int()
    .nullish()
    .transform((value) => value ?? 0),
  createdAt: time,
  closedAt: time,
  reserveEntryId: nullableId,
  closingEntryId: nullableId,
  receiptId: text,
  caseId: nullableId,
  collectionAccountId: nullableId,
  payoutType: text,
  reversalFailureCode: text,
  reversalResultSentAt: time,
  merchantName: text,
  payoutAccountName: text,
  paybillShortcode: text,
});

export const holdsSchema: z.ZodType<HoldsReport> = z.object({
  page: page(holdRowSchema),
  totalsByStatus: counts,
  amountByCurrency: z.array(currencyAmount),
});

const merchantBalanceRowSchema: z.ZodType<MerchantBalanceRow> = z.object({
  organisationId: id,
  currency: z.string(),
  available: amount,
  reserved: amount,
  total: amount,
  availableAccountId: nullableId,
  reservedAccountId: nullableId,
  status: z.string(),
  activeHoldCount: z
    .number()
    .int()
    .nullish()
    .transform((value) => value ?? 0),
  activeHoldAmount: amount,
  updatedAt: time,
  merchantName: text,
});

export const merchantBalancesSchema: z.ZodType<MerchantBalancesReport> = z.object({
  page: page(merchantBalanceRowSchema),
  totalsByStatus: counts,
  availableByCurrency: z.array(currencyAmount),
  reservedByCurrency: z.array(currencyAmount),
});

const findingRowSchema: z.ZodType<FindingRow> = z.object({
  findingId: id,
  accountId: id,
  rule: z.string(),
  status: z.string(),
  firstSeenAt: time,
  lastSeenAt: time,
  resolvedAt: time,
  providerBalance: nullableAmount,
  ledgerBalance: nullableAmount,
  difference: nullableAmount,
  providerBalanceAt: time,
});

export const findingPageSchema: z.ZodType<ReportPage<FindingRow>> = page(findingRowSchema);

const providerHeldSchema = z.object({
  account: accountRowSchema,
  latest: z
    .object({
      providerBalance: amount,
      providerBalanceAt: z.string(),
      ledgerBalanceThen: amount,
      differenceThen: amount,
    })
    .nullish()
    .transform((value) => value ?? null),
  stale: z.boolean(),
  openFindings: z.array(findingRowSchema),
});

export const floatSchema: z.ZodType<FloatPosition> = z.object({
  checkedAt: z.string(),
  floatAccounts: z.array(providerHeldSchema),
  clearingAccounts: z.array(providerHeldSchema),
});

export const controlsSchema: z.ZodType<LedgerControls> = z.object({
  healthy: z.boolean(),
  checkedAt: z.string(),
  trialBalance: z.array(
    z.object({ currency: z.string(), debitSide: amount, creditSide: amount, difference: amount })
  ),
  unbalancedEntries: z.array(
    z.object({
      journalEntryId: id,
      entryType: z.string(),
      currency: z.string(),
      totalDebit: amount,
      totalCredit: amount,
      createdAt: time,
    })
  ),
  balanceMismatches: z.array(
    z.object({
      accountId: id,
      accountName: z.string(),
      accountType: z.string(),
      currency: z.string(),
      storedBalance: amount,
      newestLineBalance: amount,
      difference: amount,
    })
  ),
  // Absent from a Finance older than the check: read as no mismatches.
  reservedMismatches: z
    .array(
      z.object({
        accountId: id,
        accountName: z.string(),
        accountType: z.string(),
        currency: z.string(),
        storedBalance: amount,
        activeHolds: amount,
        difference: amount,
      })
    )
    .default([]),
});

export const healthSchema: z.ZodType<LedgerHealth> = z.object({
  healthy: z.boolean(),
  breaks: z.number().int(),
  checkedAt: z.string(),
});

const revenueTotalsSchema = z.object({
  currency: z.string(),
  feeRevenue: amount,
  providerFeeExpense: amount,
  netRevenue: amount,
  exciseDuty: amount,
  partnerCommission: amount,
});

const chargeTypeRevenueSchema = z.object({
  currency: z.string(),
  sourceSystem: text,
  chargeTypeId: id,
  chargeTypeName: text,
  ledgerAccountCode: text,
  count: z.number().int(),
  amount,
});

export const revenueSchema: z.ZodType<RevenueReport> = z.object({
  from: z.string(),
  to: z.string(),
  totals: z.array(revenueTotalsSchema),
  byChargeType: z.array(chargeTypeRevenueSchema),
});

const bucketsSchema = z.array(z.object({ start: z.string(), netRevenue: z.array(currencyAmount) }));

export const dashboardSchema: z.ZodType<FinanceDashboard> = z.object({
  checkedAt: z.string(),
  unit: z.enum(["hour", "day", "week"]),
  revenue: z.array(revenueTotalsSchema),
  series: bucketsSchema,
  byChargeType: z.array(chargeTypeRevenueSchema),
  previousPeriod: z.object({ from: z.string(), to: z.string() }),
  previousRevenue: z.array(revenueTotalsSchema),
  previousSeries: bucketsSchema,
  waiting: z.object({
    openFindings: z.record(
      z.string(),
      z.object({ count: z.number().int(), oldestFirstSeenAt: time })
    ),
    recentDrops: z.number().int(),
    parkedForwards: z.number().int(),
    oldActiveHolds: z.object({
      count: z.number().int(),
      amountByCurrency: z.array(currencyAmount),
      oldestCreatedAt: time,
    }),
    unsentReversalResults: z.number().int(),
    ledgerBreaks: z.number().int(),
    ledgerBreaksByCheck: z.object({
      trialBalanceBreaks: z.number().int(),
      unbalancedEntries: z.number().int(),
      balanceMismatches: z.number().int(),
      reservedMismatches: z.number().int().default(0),
    }),
    pendingRefunds: z.number().int(),
    pendingPlatformPayments: z.number().int(),
    pendingAdjustments: z.number().int(),
  }),
  merchantBalances: z.object({
    totalsByStatus: counts,
    availableByCurrency: z.array(currencyAmount),
    reservedByCurrency: z.array(currencyAmount),
    totalByCurrency: z.array(currencyAmount),
  }),
  floatPosition: z.object({
    floatByCurrency: z.array(currencyAmount),
    clearingByCurrency: z.array(currencyAmount),
    staleFloatAccounts: z.number().int(),
    staleClearingAccounts: z.number().int(),
  }),
});
