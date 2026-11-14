/**
 * FIN-08 revenue and costs (spec FIN-08; contract → Revenue and costs), shared by server and
 * client. The BFF aggregates and compares with the ledger; the portal shows its figures as they
 * come, works out no totals of its own, and only lists the differences it was given as breaks.
 */
import { toCsv } from "@/lib/csv";
import { eatDayToUtcRange, eatToday } from "@/lib/time";
import { DESTINATION_TYPE_LABELS, RAIL_LABELS } from "@/features/payouts/model";

const DAY_MS = 86_400_000;
/** The longest period the BFF reports on, in days. */
export const MAX_DAYS = 366;

export interface RevenueQuery {
  /** EAT calendar days, `YYYY-MM-DD`, both inclusive. */
  fromDay: string;
  toDay: string;
}

export interface CollectionFeeRow {
  merchant: { id: number; name: string };
  service: { id: number; code: string } | null;
  currency: string;
  count: number;
  amount: string;
  fees: string;
}

export interface PayoutFeeRow {
  merchant: { id: number; name: string };
  destinationType: string;
  currency: string;
  count: number;
  amount: string;
  fees: string;
}

export interface ProviderChargeRow {
  provider: { id: number; name: string };
  rail: string;
  currency: string;
  count: number;
  charges: string;
}

export interface RevenueTotals {
  currency: string;
  collectionFees: string;
  payoutFees: string;
  fees: string;
  providerCharges: string;
  /** Fees − provider charges, from the BFF; may be negative. */
  netRevenue: string;
  ledgerFeeRevenue: string;
  /** Fees − the ledger's fee revenue movement. */
  feeDifference: string;
  ledgerProviderExpense: string;
  /** Provider charges − the ledger's provider expense movement. */
  chargeDifference: string;
}

export interface RevenueReport {
  from: string;
  to: string;
  checkedAt: string;
  collectionFees: CollectionFeeRow[];
  payoutFees: PayoutFeeRow[];
  providerCharges: ProviderChargeRow[];
  totals: RevenueTotals[];
}

/** The number of EAT days in a valid period, or null when it isn't one. */
function daysIn(fromDay: string, toDay: string): number | null {
  try {
    const { from, to } = eatDayToUtcRange(fromDay, toDay);
    return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
  } catch {
    return null;
  }
}

/** A period the BFF accepts: valid EAT days, forwards, at most {@link MAX_DAYS}. */
export function isRevenuePeriod(fromDay: string, toDay: string): boolean {
  const days = daysIn(fromDay, toDay);
  return days !== null && days <= MAX_DAYS;
}

/**
 * The period from the URL, or the default when it's missing or not one the BFF accepts: this
 * month to date in East Africa Time (decided 2026-11-14), today included.
 */
export function revenuePeriod(from: unknown, to: unknown, now: Date = new Date()): RevenueQuery {
  if (typeof from === "string" && typeof to === "string" && isRevenuePeriod(from, to))
    return { fromDay: from, toDay: to };
  const toDay = eatToday(now);
  return { fromDay: `${toDay.slice(0, 8)}01`, toDay };
}

export interface RevenueBreak {
  currency: string;
  kind: "FEES" | "PROVIDER_CHARGES";
  /** What the fee and charge records add up to. */
  records: string;
  /** What the ledger account moved in the period. */
  ledger: string;
  difference: string;
  /** The ledger account whose statement explains the movement. */
  account: "FEE_REVENUE" | "PROVIDER_FEE_EXPENSE";
}

/** Every non-zero difference the BFF reported, fees and provider charges apart (spec FIN-08). */
export function revenueBreaks(totals: readonly RevenueTotals[]): RevenueBreak[] {
  return totals.flatMap((row) => [
    ...(row.feeDifference !== "0"
      ? [
          {
            currency: row.currency,
            kind: "FEES" as const,
            records: row.fees,
            ledger: row.ledgerFeeRevenue,
            difference: row.feeDifference,
            account: "FEE_REVENUE" as const,
          },
        ]
      : []),
    ...(row.chargeDifference !== "0"
      ? [
          {
            currency: row.currency,
            kind: "PROVIDER_CHARGES" as const,
            records: row.providerCharges,
            ledger: row.ledgerProviderExpense,
            difference: row.chargeDifference,
            account: "PROVIDER_FEE_EXPENSE" as const,
          },
        ]
      : []),
  ]);
}

export const destinationLabel = (type: string) =>
  DESTINATION_TYPE_LABELS[type as keyof typeof DESTINATION_TYPE_LABELS] ?? type;
export const railLabel = (rail: string) => RAIL_LABELS[rail as keyof typeof RAIL_LABELS] ?? rail;

type CsvRow = {
  kind: string;
  who: string;
  what: string;
  currency: string;
  count: number;
  amount: string;
  fees: string;
};

/** The three tables as one CSV, one line per row, amounts exactly as the BFF sent them. */
export function revenueCsv(report: RevenueReport): string {
  const rows: CsvRow[] = [
    ...report.collectionFees.map((row) => ({
      kind: "Collection fee",
      who: row.merchant.name,
      what: row.service?.code ?? "",
      currency: row.currency,
      count: row.count,
      amount: row.amount,
      fees: row.fees,
    })),
    ...report.payoutFees.map((row) => ({
      kind: "Payout fee",
      who: row.merchant.name,
      what: destinationLabel(row.destinationType),
      currency: row.currency,
      count: row.count,
      amount: row.amount,
      fees: row.fees,
    })),
    ...report.providerCharges.map((row) => ({
      kind: "Provider charge",
      who: row.provider.name,
      what: railLabel(row.rail),
      currency: row.currency,
      count: row.count,
      amount: "",
      fees: row.charges,
    })),
  ];
  return toCsv<CsvRow>(
    [
      { label: "Kind", value: (row) => row.kind },
      { label: "Merchant or provider", value: (row) => row.who },
      { label: "Service, destination or rail", value: (row) => row.what },
      { label: "Currency", value: (row) => row.currency },
      { label: "Count", value: (row) => row.count },
      { label: "Amount", value: (row) => row.amount },
      { label: "Fees or charges", value: (row) => row.fees },
    ],
    rows
  );
}
