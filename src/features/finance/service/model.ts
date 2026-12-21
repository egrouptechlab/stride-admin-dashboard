/**
 * The Finance workspace's reports, read live from finance-service's `/reports/**` (the ledger).
 * View models mirror the service's records; money stays the exact decimal string it sent
 * (`"12500.00"`), and every figure, sum and count is the service's own. Shared by server and client.
 */
import { moneyChange, type Change } from "@/lib/dashboard-series";
import type { StatusLooks } from "@/lib/status";
import { eatDayToUtcRange } from "@/lib/time";

export type { ServiceError } from "@/features/collections/service/model";

// ---------------------------------------------------------------------------------------------
// Records, as the service sends them

export interface CurrencyAmount {
  currency: string;
  amount: string;
}

/** A page of a service list; pages count from 0 on the wire, from 1 on screen. */
export interface ReportPage<T> {
  records: T[];
  pageNumber: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
}

/** One department wallet: its budget now, and what moved it in the period. */
export interface WalletSummaryRow {
  walletId: string;
  displayName: string;
  purposeCode: string;
  ownerId: string;
  currency: string;
  status: string;
  available: string;
  reserved: string;
  allocated: string;
  returned: string;
  /** Spent in the period, provider fees included; `fees` is that fee alone. */
  captured: string;
  /** Reservations of payments that failed or were refused, given back. */
  released: string;
  fees: string;
  /** Whether the budget agrees with every movement the wallet ever had. */
  balanceMatchesMovements: boolean;
}

/** The summary's figures for one currency, over every wallet the filters match. */
export interface WalletCurrencyTotals {
  currency: string;
  available: string;
  reserved: string;
  allocated: string;
  returned: string;
  captured: string;
  released: string;
  fees: string;
}

export interface WalletSummaryReport {
  from: string;
  to: string;
  wallets: ReportPage<WalletSummaryRow>;
  totals: WalletCurrencyTotals[];
}

/** A wallet payment as reported: the payee and the kind of destination, never its numbers. */
export interface WalletPaymentRow {
  paymentId: string;
  walletId: string;
  displayName: string;
  ownerId: string;
  reference: string;
  payeeName: string;
  destinationType: string;
  amount: string;
  /** The amount plus the provider's fee, once held; null before. */
  totalDebit: string | null;
  fee: string | null;
  currency: string;
  status: string;
  proposedBy: number | null;
  approvedBy: number | null;
  payoutId: string | null;
  failureCode: string | null;
  proposedAt: string;
}

/** The matching payments in one currency and status. */
export interface WalletPaymentTotal {
  currency: string;
  status: string;
  count: number;
  amount: string;
  fees: string;
}

export interface WalletPaymentsReport {
  from: string;
  to: string;
  payments: ReportPage<WalletPaymentRow>;
  totals: WalletPaymentTotal[];
}

export interface AccountRow {
  accountId: number;
  accountName: string;
  accountType: string;
  ownerType: string;
  /** An organisation, collection or payout account ID by `ownerType`. */
  ownerRef: string | null;
  /** The owner's name, once finance-service sends it; until then the reference stands alone. */
  ownerName?: string | null;
  currency: string;
  balanceIncreasesOn: string;
  balance: string;
  allowNegative: boolean;
  status: string;
  version: number;
  updatedAt: string | null;
  /** When the latest entry posted to the account, once finance-service sends it. */
  lastEntryAt?: string | null;
  /** How many entries have posted to the account, once finance-service sends it. */
  entryCount?: number | null;
}

export interface StatementLine {
  journalLineId: number;
  journalEntryId: number;
  entryType: string;
  postedAt: string | null;
  businessDate: string | null;
  sourceSystem: string | null;
  sourceReference: string | null;
  debit: string;
  credit: string;
  balanceAfter: string;
}

export interface AccountStatement {
  account: AccountRow;
  from: string;
  to: string;
  /** The balance before the period and at its end, whatever page is shown. */
  openingBalance: string;
  closingBalance: string;
  lines: ReportPage<StatementLine>;
}

export interface EntryRow {
  journalEntryId: number;
  postingKey: string | null;
  entryType: string;
  sourceSystem: string | null;
  sourceReference: string | null;
  currency: string;
  totalAmount: string;
  postedAt: string | null;
  /** The service, or `ops-user:<id>` for an ops entry. */
  createdBy: string | null;
  reversesEntryId: number | null;
  /** Free-text narration, e.g. an ops adjustment's reason; often absent on a service-posted entry. */
  description: string | null;
}

export interface ChargeAllocation {
  chargeTypeId: number;
  /** The charge type's name as Collection sent it; null on allocations made before names were kept. */
  chargeTypeName?: string | null;
  ledgerAccountCode: string | null;
  payeeRef: string | null;
  paidBy: string | null;
  amount: string;
}

export interface EntryLine {
  journalLineId: number;
  account: {
    accountId: number;
    accountName: string;
    accountType: string;
    ownerType: string | null;
    ownerRef: string | null;
    /** The merchant's trading name for a merchant-owned account, once finance-service knows it. */
    ownerName?: string | null;
  };
  debit: string;
  credit: string;
  balanceAfter: string;
  /** The account's version after this line; matches a provider balance snapshot's ledger sequence. */
  accountSequence: number;
  chargeAllocations: ChargeAllocation[];
}

export interface EntryDetail {
  entry: EntryRow;
  businessDate: string | null;
  periodId: number | null;
  reversedByEntryId: number | null;
  /** The consumed event the entry was posted from; null for an ops entry. */
  inboxEvent: {
    sourceSystem: string | null;
    eventType: string | null;
    transportEventId: string | null;
  } | null;
  lines: EntryLine[];
}

export interface HoldRow {
  payoutHoldId: number;
  holdKind: string;
  payoutPublicId: string | null;
  organisationId: number | null;
  payoutMerchantId: number | null;
  payoutAccountId: number | null;
  currency: string;
  amount: string;
  status: string;
  forwardStatus: string | null;
  forwardTries: number;
  createdAt: string | null;
  closedAt: string | null;
  reserveEntryId: number | null;
  closingEntryId: number | null;
  /** Refund-only fields: null on a merchant payout's hold. */
  receiptId: string | null;
  caseId: number | null;
  collectionAccountId: number | null;
  payoutType: string | null;
  refundFailureCode: string | null;
  refundResultSentAt: string | null;
  /** The merchant `organisationId` names, once finance-service knows it. */
  merchantName?: string | null;
  /** The payout account the payout leaves from, as Payout named it when quoting. */
  payoutAccountName?: string | null;
  /** The paybill a merchant refund's receipt came in on. */
  paybillShortcode?: string | null;
}

export interface HoldsReport {
  page: ReportPage<HoldRow>;
  /** Every hold by status, whatever the filters. */
  totalsByStatus: Record<string, number>;
  /** The held amount per currency, following the filters. */
  amountByCurrency: CurrencyAmount[];
}

export interface MerchantBalanceRow {
  organisationId: number;
  currency: string;
  available: string;
  reserved: string;
  total: string;
  availableAccountId: number | null;
  availableVersion: number | null;
  reservedAccountId: number | null;
  reservedVersion: number | null;
  status: string;
  activeHoldCount: number;
  activeHoldAmount: string;
  updatedAt: string | null;
  /** The merchant's trading name, once finance-service knows it. */
  merchantName?: string | null;
}

export interface MerchantBalancesReport {
  page: ReportPage<MerchantBalanceRow>;
  /** Every merchant and currency by status, whatever the filters. */
  totalsByStatus: Record<string, number>;
  availableByCurrency: CurrencyAmount[];
  reservedByCurrency: CurrencyAmount[];
}

export interface FindingRow {
  findingId: number;
  accountId: number;
  rule: string;
  status: string;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  resolvedAt: string | null;
  /** Null when the finding has no figure (a NO_PROVIDER_BALANCE finding never does): not zero. */
  providerBalance: string | null;
  ledgerBalance: string | null;
  difference: string | null;
  providerBalanceAt: string | null;
}

export interface ProviderHeldAccount {
  account: AccountRow;
  /** The newest provider balance; null when the provider never reported one. */
  latest: {
    providerBalance: string;
    providerBalanceAt: string;
    ledgerBalanceThen: string;
    differenceThen: string;
  } | null;
  stale: boolean;
  openFindings: FindingRow[];
}

export interface FloatPosition {
  checkedAt: string;
  floatAccounts: ProviderHeldAccount[];
  clearingAccounts: ProviderHeldAccount[];
}

export interface TrialBalanceRow {
  currency: string;
  debitSide: string;
  creditSide: string;
  difference: string;
}

export interface LedgerControls {
  healthy: boolean;
  checkedAt: string;
  trialBalance: TrialBalanceRow[];
  unbalancedEntries: {
    journalEntryId: number;
    entryType: string;
    currency: string;
    totalDebit: string;
    totalCredit: string;
    postedAt: string | null;
  }[];
  balanceMismatches: {
    accountId: number;
    accountName: string;
    accountType: string;
    currency: string;
    storedBalance: string;
    newestLineBalance: string;
    difference: string;
  }[];
}

export interface LedgerHealth {
  healthy: boolean;
  breaks: number;
  checkedAt: string;
}

export interface RevenueTotals {
  currency: string;
  feeRevenue: string;
  providerFeeExpense: string;
  netRevenue: string;
  exciseDuty: string;
  partnerCommission: string;
}

export interface ChargeTypeRevenue {
  currency: string;
  sourceSystem: string | null;
  chargeTypeId: number;
  /** The charge type's latest name in the period; null if none of its allocations carried one. */
  chargeTypeName?: string | null;
  ledgerAccountCode: string | null;
  count: number;
  amount: string;
}

export interface RevenueReport {
  from: string;
  to: string;
  totals: RevenueTotals[];
  byChargeType: ChargeTypeRevenue[];
}

export interface NetRevenueBucket {
  start: string;
  netRevenue: CurrencyAmount[];
}

export interface FinanceDashboard {
  checkedAt: string;
  unit: "hour" | "day" | "week";
  revenue: RevenueTotals[];
  series: NetRevenueBucket[];
  byChargeType: ChargeTypeRevenue[];
  previousPeriod: { from: string; to: string };
  previousRevenue: RevenueTotals[];
  previousSeries: NetRevenueBucket[];
  waiting: {
    /** Open reconcile findings per rule, with the oldest first-seen time. */
    openFindings: Record<string, { count: number; oldestFirstSeenAt: string | null }>;
    recentDrops: number;
    parkedForwards: number;
    oldActiveHolds: {
      count: number;
      amountByCurrency: CurrencyAmount[];
      oldestCreatedAt: string | null;
    };
    unsentRefundResults: number;
    ledgerBreaks: number;
    /** The same total, by which of the ledger's own checks is failing. */
    ledgerBreaksByCheck: {
      trialBalanceBreaks: number;
      unbalancedEntries: number;
      balanceMismatches: number;
    };
    /** Ops proposals awaiting a second user's approval, each a different queue. */
    pendingRefunds: number;
    pendingPlatformPayments: number;
    pendingAdjustments: number;
  };
  /** Every merchant's balance across the platform, independent of the period on screen. */
  merchantBalances: {
    /** Every merchant and currency by status. */
    totalsByStatus: Record<string, number>;
    availableByCurrency: CurrencyAmount[];
    reservedByCurrency: CurrencyAmount[];
    /** Available plus reserved, the service's own sum, per currency. */
    totalByCurrency: CurrencyAmount[];
  };
  /** Money in provider-held accounts right now, independent of the period on screen. */
  floatPosition: {
    /** Payout float, available to send payouts, by currency. */
    floatByCurrency: CurrencyAmount[];
    /** Collection clearing, awaiting settlement, by currency. */
    clearingByCurrency: CurrencyAmount[];
    /** Float or clearing accounts, respectively, with no recent provider balance. */
    staleFloatAccounts: number;
    staleClearingAccounts: number;
  };
}

// ---------------------------------------------------------------------------------------------
// Queries: what a screen asks for, in the portal's terms

/** The service refuses a longer period. */
export const MAX_PERIOD_DAYS = 366;
/** The service's page size limit. */
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 10;

/** EAT calendar days, both inclusive, `YYYY-MM-DD`; empty strings when unset. */
export interface DayRange {
  fromDay: string;
  toDay: string;
}

interface Paged {
  /** From 1. */
  page: number;
  pageSize: number;
}

export const ACCOUNT_SORTS = ["accountName", "balance"] as const;
export interface AccountsQuery extends Paged {
  accountType: string;
  ownerType: string;
  ownerRef: string;
  currency: string;
  status: string;
  /** Part of the account's or its merchant owner's name. */
  search?: string;
  sort: (typeof ACCOUNT_SORTS)[number];
}

export interface StatementQuery extends Paged, DayRange {
  accountId: number;
}

export interface EntriesQuery extends Paged, DayRange {
  sourceReference: string;
  entryType: string;
  currency: string;
}

/** The filters that bound a journal total, with no page: a total covers every matching entry. */
export type EntryTotalsQuery = Omit<EntriesQuery, "page" | "pageSize">;

export interface EntryTotals {
  /** Collection-sourced entries' amounts, summed by currency across every matching page. */
  collections: CurrencyAmount[] | null;
  /** The same, for payout-sourced entries. */
  payouts: CurrencyAmount[] | null;
}

export const HOLD_STATUSES = ["ACTIVE", "CAPTURED", "RELEASED"] as const;
export interface HoldsQuery extends Paged, DayRange {
  status: (typeof HOLD_STATUSES)[number];
  holdKind: string;
  organisationId: string;
  currency: string;
  forwardStatus: string;
}

export const BALANCE_SORTS = ["available", "total"] as const;
export interface BalancesQuery extends Paged {
  organisationId: string;
  currency: string;
  status: string;
  sort: (typeof BALANCE_SORTS)[number];
}

export const FINDING_STATUSES = ["OPEN", "RESOLVED"] as const;
export interface FindingsQuery extends Paged {
  status: (typeof FINDING_STATUSES)[number];
  rule: string;
  accountId: string;
}

/** The department wallets' budgets, one row per wallet, for a period of movements. */
export interface WalletSummaryQuery extends Paged, DayRange {
  /** The department's reference. */
  ownerId: string;
  purposeCode: string;
  currency: string;
  status: string;
}

/** Wallet payments proposed in a period. */
export interface WalletPaymentsQuery extends Paged, DayRange {
  walletId: string;
  ownerId: string;
  currency: string;
  status: string;
}

/** `day` moved by `days` (negative for earlier), on the calendar. */
export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/** Whole days from `fromDay` to `toDay`, both counted. */
export function daysInRange(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(toDay) - Date.parse(fromDay)) / 86_400_000) + 1;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The words for a period the service would refuse, or null when it is fine: both days set,
 * in order, and at most 366 of them.
 */
export function periodProblem(range: DayRange): string | null {
  if (!DAY.test(range.fromDay) || !DAY.test(range.toDay)) return "Choose both dates";
  const days = daysInRange(range.fromDay, range.toDay);
  if (!(days >= 1)) return "The end date is before the start date";
  if (days > MAX_PERIOD_DAYS) return `Choose at most ${MAX_PERIOD_DAYS} days`;
  return null;
}

/**
 * EAT days as the service's `from` (included) and `to` (excluded) UTC instants, e.g. 1–7 Dec
 * → `2026-11-30T21:00:00.000Z` … `2026-12-07T21:00:00.000Z`. Throws on a period it would refuse.
 */
export function periodParams(range: DayRange): { from: string; to: string } {
  const problem = periodProblem(range);
  if (problem) throw new Error(problem);
  return eatDayToUtcRange(range.fromDay, range.toDay);
}

/** An optional date filter: both days or neither, as the service wants. */
function optionalPeriod(range: DayRange): { from?: string; to?: string } {
  return range.fromDay || range.toDay ? periodParams(range) : {};
}

/** Page 1 on screen is page 0 on the wire; the size stays within the service's 1–100. */
export function pageParams({ page, pageSize }: Paged): { page: string; size: string } {
  const size = Math.min(Math.max(Math.trunc(pageSize) || DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
  return { page: String(Math.max(Math.trunc(page) || 1, 1) - 1), size: String(size) };
}

/** Drops unset filters, so the service sees only what was chosen. */
function clean(params: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(params)
      .map(([key, value]) => [key, value?.trim()] as const)
      .filter((entry): entry is readonly [string, string] => Boolean(entry[1]))
  );
}

export const accountsParams = (query: AccountsQuery) =>
  clean({
    ...pageParams(query),
    accountType: query.accountType,
    ownerType: query.ownerType,
    ownerRef: query.ownerRef,
    currency: query.currency,
    status: query.status,
    search: query.search,
    sort: query.sort,
  });

export const statementParams = (query: StatementQuery) =>
  clean({ ...pageParams(query), ...periodParams(query) });

export const entriesParams = (query: EntriesQuery) =>
  clean({
    ...pageParams(query),
    ...optionalPeriod(query),
    sourceReference: query.sourceReference,
    entryType: query.entryType,
    currency: query.currency,
  });

export const holdsParams = (query: HoldsQuery) =>
  clean({
    ...pageParams(query),
    ...optionalPeriod(query),
    status: query.status,
    holdKind: query.holdKind,
    organisationId: query.organisationId,
    currency: query.currency,
    forwardStatus: query.forwardStatus,
  });

export const balancesParams = (query: BalancesQuery) =>
  clean({
    ...pageParams(query),
    organisationId: query.organisationId,
    currency: query.currency,
    status: query.status,
    sort: query.sort,
  });

export const findingsParams = (query: FindingsQuery) =>
  clean({
    ...pageParams(query),
    status: query.status,
    rule: query.rule,
    accountId: query.accountId,
  });

export const walletSummaryParams = (query: WalletSummaryQuery) =>
  clean({
    ...pageParams(query),
    ...periodParams(query),
    ownerId: query.ownerId,
    purposeCode: query.purposeCode,
    currency: query.currency,
    status: query.status,
  });

export const walletPaymentsParams = (query: WalletPaymentsQuery) =>
  clean({
    ...pageParams(query),
    ...periodParams(query),
    walletId: query.walletId,
    ownerId: query.ownerId,
    currency: query.currency,
    status: query.status,
  });

export const defaultAccountsQuery = (): AccountsQuery => ({
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  accountType: "",
  ownerType: "",
  ownerRef: "",
  currency: "",
  status: "",
  sort: "accountName",
});

export const defaultEntriesQuery = (): EntriesQuery => ({
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  sourceReference: "",
  entryType: "",
  currency: "",
  fromDay: "",
  toDay: "",
});

export const defaultHoldsQuery = (): HoldsQuery => ({
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  status: "ACTIVE",
  holdKind: "",
  organisationId: "",
  currency: "",
  forwardStatus: "",
  fromDay: "",
  toDay: "",
});

export const defaultBalancesQuery = (): BalancesQuery => ({
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  organisationId: "",
  currency: "",
  status: "",
  sort: "available",
});

export const defaultFindingsQuery = (): FindingsQuery => ({
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  status: "OPEN",
  rule: "",
  accountId: "",
});

/** The last 30 EAT days: the wallet reports always need a period. */
const lastThirtyDays = (today: string): DayRange => ({
  fromDay: addDays(today, -29),
  toDay: today,
});

export const defaultWalletSummaryQuery = (today: string): WalletSummaryQuery => ({
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  ...lastThirtyDays(today),
  ownerId: "",
  purposeCode: "",
  currency: "",
  status: "",
});

export const defaultWalletPaymentsQuery = (today: string): WalletPaymentsQuery => ({
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  ...lastThirtyDays(today),
  walletId: "",
  ownerId: "",
  currency: "",
  status: "",
});

// ---------------------------------------------------------------------------------------------
// Exact money

const DECIMAL = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

/** A decimal amount in cents, exactly (`"-12.5"` → `-1250n`); null for anything else. */
export function toCents(amount: string | null | undefined): bigint | null {
  const match = DECIMAL.exec((amount ?? "").trim());
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  const cents = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0") || "0");
  return sign === "-" ? -cents : cents;
}

/** The inverse of `toCents`: cents back to a decimal amount string. */
function centsToAmount(cents: bigint): string {
  const absolute = cents < BigInt(0) ? -cents : cents;
  return `${cents < BigInt(0) ? "-" : ""}${absolute / BigInt(100)}.${String(
    absolute % BigInt(100)
  ).padStart(2, "0")}`;
}

/**
 * Sums entries' amounts by currency for one source system, exactly, across however many rows the
 * caller fetched (one page or every matching page); null if an amount in scope can't be totalled.
 */
export function sumEntriesByCurrency(
  rows: readonly Pick<EntryRow, "sourceSystem" | "currency" | "totalAmount">[],
  source: "COLLECTION" | "PAYOUT"
): CurrencyAmount[] | null {
  const totals = new Map<string, bigint>();
  for (const row of rows) {
    if (row.sourceSystem !== source) continue;
    const cents = toCents(row.totalAmount);
    if (cents === null) return null;
    totals.set(row.currency, (totals.get(row.currency) ?? BigInt(0)) + cents);
  }
  return Array.from(totals, ([currency, cents]) => ({ currency, amount: centsToAmount(cents) }));
}

/** Whether an amount is exactly zero (`"0.00"`, `"-0.00"`, `"0"`). */
export const isZeroAmount = (amount: string | null | undefined) => toCents(amount) === BigInt(0);

/** Whether an amount is below zero. */
export const isNegativeAmount = (amount: string | null | undefined) =>
  (toCents(amount) ?? BigInt(0)) < BigInt(0);

/**
 * Money against the previous period, in percent, worked out on exact cents. Null without a
 * figure before, or (for a figure that can be a loss, like net revenue) when it was not above
 * zero: a percentage of nothing or of a loss says nothing.
 */
export function amountChange(
  current: string | undefined,
  previous: string | undefined,
  { positiveBase = false }: { positiveBase?: boolean } = {}
): Change | null {
  const now = toCents(current);
  const before = toCents(previous ?? "0");
  if (now === null || before === null) return null;
  if (positiveBase && before <= BigInt(0)) return null;
  return moneyChange(now.toString(), before.toString());
}

// ---------------------------------------------------------------------------------------------
// Labels and tones: the service's values mapped for people; any other value shows as-is

/** Who paid a charge, as collection-service's charge configuration names them. */
export { PAID_BY_LABELS } from "@/features/collections/config/model";

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  MERCHANT_AVAILABLE: "Merchant available",
  MERCHANT_RESERVED: "Merchant reserved",
  COLLECTION_CLEARING: "Collection clearing",
  SUSPENSE: "Suspense",
  SUSPENSE_REFUND_HOLD: "Suspense refund hold",
  PAYOUT_FLOAT: "Payout float",
  FLOAT_FUNDING: "Float funding",
  FEE_REVENUE: "Fee revenue",
  EXCISE_DUTY_PAYABLE: "Excise duty payable",
  PARTNER_COMMISSION_PAYABLE: "Partner commission payable",
  PLATFORM_BANK: "Platform bank",
  PROVIDER_FEE_EXPENSE: "Provider fee expense",
};

/** What each account is for, in words a reviewer outside finance can follow. */
export const ACCOUNT_TYPE_PURPOSES: Record<string, string> = {
  MERCHANT_AVAILABLE: "Money a merchant can withdraw",
  MERCHANT_RESERVED: "Money held back from a merchant's balance",
  COLLECTION_CLEARING: "Collections received on a paybill, awaiting settlement",
  SUSPENSE: "Collections that could not be matched to a merchant",
  SUSPENSE_REFUND_HOLD: "Suspense money held while a refund is decided",
  PAYOUT_FLOAT: "Funds available to send payouts",
  FLOAT_FUNDING: "Platform money used to fund payout floats",
  FEE_REVENUE: "Fees the platform has earned",
  EXCISE_DUTY_PAYABLE: "Excise duty owed to the tax authority",
  PARTNER_COMMISSION_PAYABLE: "Commission owed to a partner",
  PLATFORM_BANK: "The platform's bank balance",
  PROVIDER_FEE_EXPENSE: "Fees charged by providers",
};

/** The side a balance grows on, as the service writes it ("Debit" or "Credit"). */
export const normalSideLabel = (balanceIncreasesOn: string) =>
  balanceIncreasesOn.toUpperCase() === "DEBIT" ? "Debit" : "Credit";

export const OWNER_TYPE_LABELS: Record<string, string> = {
  MERCHANT: "Merchant",
  COLLECTION_ACCOUNT: "Paybill",
  PAYOUT_ACCOUNT: "Payout account",
  PLATFORM: "Platform",
  PARTNER: "Partner",
  BANK_ACCOUNT: "Bank account",
};

export const ENTRY_TYPE_LABELS: Record<string, string> = {
  PAYOUT_RESERVE: "Payout reserved",
  PAYOUT_RELEASE: "Payout released",
  PAYOUT_CAPTURE: "Payout paid",
  FLOAT_FUNDING: "Float funded",
  FLOAT_WITHDRAWAL: "Float withdrawn",
  COLLECTION_SETTLEMENT: "Collection settled",
  COLLECTION_RECEIPT: "Payment received",
  SUSPENSE_RECEIPT: "Into suspense",
  SUSPENSE_ALLOCATION: "Suspense allocated",
  SUSPENSE_REFUND_HOLD: "Suspense refund held",
  SUSPENSE_REFUND_RELEASE: "Suspense refund released",
  SUSPENSE_REFUND_CAPTURE: "Suspense refunded",
  REVERSAL: "Reversal",
  ADJUSTMENT: "Adjustment",
};

export const HOLD_KIND_LABELS: Record<string, string> = {
  MERCHANT_PAYOUT: "Merchant payout",
  SUSPENSE_REFUND: "Suspense refund",
  MERCHANT_REFUND: "Merchant refund",
};

export const RULE_LABELS: Record<string, { label: string; note: string }> = {
  DRIFT: { label: "Drift", note: "Provider and ledger balances differ" },
  LEDGER_BEHIND: {
    label: "Ledger behind",
    note: "The provider shows money the ledger hasn't posted",
  },
  UNEXPLAINED_DROP: {
    label: "Unexplained drop",
    note: "The provider balance fell with no entry to explain it",
  },
  NO_PROVIDER_BALANCE: {
    label: "No provider balance",
    note: "The provider hasn't reported a balance",
  },
};

export const ACCOUNT_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  FROZEN: { label: "Frozen", tone: "danger" },
  CLOSED: { label: "Closed", tone: "neutral" },
};

export const HOLD_LOOKS: StatusLooks = {
  ACTIVE: { label: "Held", tone: "warning" },
  CAPTURED: { label: "Captured", tone: "success" },
  RELEASED: { label: "Released", tone: "neutral" },
};

export const FORWARD_LOOKS: StatusLooks = {
  PENDING: { label: "Forward pending", tone: "info" },
  ACCEPTED: { label: "Forwarded", tone: "success" },
  REFUSED: { label: "Forward refused", tone: "danger" },
};

export const FINDING_LOOKS: StatusLooks = {
  OPEN: { label: "Open", tone: "danger" },
  RESOLVED: { label: "Resolved", tone: "neutral" },
};

/** Who posted an entry: a service by name, or an ops user. */
export function createdByText(createdBy: string | null): string {
  if (!createdBy) return "—";
  const ops = /^ops-user:(.+)$/.exec(createdBy);
  return ops ? `Ops user #${ops[1]}` : createdBy;
}

export const label = (labels: Record<string, string>, code: string | null | undefined) =>
  code ? (labels[code] ?? code) : "—";

/** Whether a currency code from a filter is plausible: three capital letters. */
export const isCurrencyCode = (value: string) => /^[A-Z]{3}$/.test(value);

// ---------------------------------------------------------------------------------------------
// Where things open

export const entryHref = (id: number) => `/finance/entries/${id}`;
/** The wallet payments report for one wallet and the period on screen. */
export const walletPaymentsHref = (walletId: string, range: DayRange) =>
  `/finance/wallet-payments?${new URLSearchParams({ wallet: walletId, from: range.fromDay, to: range.toDay })}`;
export const statementHref = (accountId: number) => `/finance/accounts/${accountId}`;
export const holdsHref = (params: Record<string, string> = {}) => {
  const search = new URLSearchParams(params).toString();
  return `/finance/holds${search ? `?${search}` : ""}`;
};
export const findingsHref = (params: Record<string, string> = {}) => {
  const search = new URLSearchParams(params).toString();
  return `/finance/reconciliation${search ? `?${search}` : ""}`;
};
export const balancesHref = (params: Record<string, string> = {}) => {
  const search = new URLSearchParams(params).toString();
  return `/finance/balances${search ? `?${search}` : ""}`;
};
/** A payout hold's payout, on the payouts page that reads payout-service. */
export const payoutHref = (publicId: string) => `/payouts/list/${encodeURIComponent(publicId)}`;
