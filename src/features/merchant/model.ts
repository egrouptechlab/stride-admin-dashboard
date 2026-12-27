import type { z } from "zod";
import type { DayRange, OverviewPreset } from "@/lib/day-range";
import type { ServiceRead } from "@/features/collections/service/api";
import { PAYOUT_STATUSES } from "@/features/payouts/service/model";
import type {
  merchantBalanceSchema,
  merchantCollectionAccountSchema,
  merchantCollectionPushSchema,
  merchantPayoutAccountSchema,
  merchantPayoutChargeSchema,
  merchantPayoutPageSchema,
  merchantPayoutRowSchema,
  merchantPayoutServiceSchema,
  merchantPayoutSubmitSchema,
  merchantReceiptPageSchema,
  merchantReceiptRowSchema,
  merchantServiceSchema,
} from "./schemas";

export type MerchantBalance = z.infer<typeof merchantBalanceSchema>;
export type MerchantPayoutRow = z.infer<typeof merchantPayoutRowSchema>;
export type MerchantReceiptRow = z.infer<typeof merchantReceiptRowSchema>;
export type MerchantPayoutAccount = z.infer<typeof merchantPayoutAccountSchema>;
export type MerchantPayoutService = z.infer<typeof merchantPayoutServiceSchema>;
export type MerchantPayoutSubmitResult = z.infer<typeof merchantPayoutSubmitSchema>;
export type MerchantPayoutPage = z.infer<typeof merchantPayoutPageSchema>;
export type MerchantReceiptPage = z.infer<typeof merchantReceiptPageSchema>;
export type MerchantPayoutCharge = z.infer<typeof merchantPayoutChargeSchema>;
export type MerchantCollectionPushResult = z.infer<typeof merchantCollectionPushSchema>;
export type MerchantService = z.infer<typeof merchantServiceSchema>;
export type MerchantCollectionAccount = z.infer<typeof merchantCollectionAccountSchema>;

/** The Overview tab's two independent reads: one service down never hides the other. */
export interface MerchantOverview {
  recentPayouts: MerchantPayoutRow[];
  recentCollections: MerchantReceiptRow[];
}

/** How many of the most recent payouts and collections the Overview page shows. */
export const RECENT_LIMIT = 5;

/**
 * One status's exact count, read from the service's own `totalElements`/`totalRecords` for that
 * filter (never summed or estimated client-side): a stat card's figure, or a chart's slice.
 */
export interface StatusCount {
  status: string;
  count: number;
}

/** One currency's exact sum over the rows read for a period (see `PeriodTotal`). */
export interface PeriodAmount {
  currencyCode: string;
  amount: string;
}

/**
 * An all-time stat card's own total (MER-01): the service's exact count, and the money summed over
 * the newest rows actually read for it — up to `ACTIVITY_SAMPLE_PAGES` pages, grouped by currency,
 * never a sum invented beyond what was read. `coverage` is `[rows read, all-time total]`: when they
 * differ, the amount covers only the newest rows, not every one, and the card says so.
 */
export interface TotalStat {
  count: number;
  amounts: PeriodAmount[];
  coverage: [number, number];
}

/**
 * One side (payouts or collections) of the Overview tab's period filter: the exact count for the
 * period and the one before it (the service's own `totalElements`/`totalRecords`), and the money
 * summed over the rows actually read for the period — up to `ACTIVITY_SAMPLE_PAGES` pages, newest
 * first, never estimated — grouped by currency, since a merchant can hold more than one. `coverage`
 * is `[rows read, period total]`: when they differ, the amount is only from the newest rows, not
 * the whole period, and the view says so. `previousCount` is `undefined`, not a fake zero, when
 * that read itself failed.
 */
export interface PeriodTotal {
  count: number;
  previousCount: number | undefined;
  amounts: PeriodAmount[];
  coverage: [number, number];
}

/** The most rows (across pages of `ACTIVITY_SAMPLE_PAGE_SIZE`) a period's money total reads. */
export const ACTIVITY_SAMPLE_PAGES = 10;
export const ACTIVITY_SAMPLE_PAGE_SIZE = 100;

/**
 * The Overview tab's period-filtered activity (MER-01): payouts and collections over a chosen
 * period (today, the last 3/7/30/90 days, or a custom range) against the same number of days
 * before it, plus each side's own status breakdown for that period. One side failing never hides
 * the other.
 */
export interface MerchantActivity {
  preset: OverviewPreset;
  period: DayRange;
  previous: DayRange;
  generatedAt: string;
  payouts: ServiceRead<PeriodTotal>;
  collections: ServiceRead<PeriodTotal>;
  payoutsByStatus: ServiceRead<StatusCount[]>;
  collectionsByStatus: ServiceRead<StatusCount[]>;
}

export const MERCHANT_PAYOUT_PAGE_SIZE = 10;

type SearchParams = Record<string, string | string[] | undefined>;

/** A page/size pair from a page's search params, falling back to `fallbackSize` for either. */
// The page sizes `Pagination` offers (its own `PAGE_SIZES`, kept here too: that component is
// "use client", and a server page may only import plain values from a server-safe module).
const PAGE_SIZES = [10, 15, 25, 30, 50, 100];

function readPaging(raw: (key: string) => string, fallbackSize: number) {
  const page = Number(raw("page"));
  const size = Number(raw("size"));
  return {
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    size: PAGE_SIZES.includes(size) ? size : fallbackSize,
  };
}

/** A reference code read from the URL: trimmed, and dropped if it's unreasonably long. */
const MAX_REFERENCE_FILTER = 100;
function readReference(raw: (key: string) => string, key: string): string {
  const value = raw(key).trim();
  return value.length > 0 && value.length <= MAX_REFERENCE_FILTER ? value : "";
}

/**
 * The Payouts page's filter: by status, the merchant's own transaction ID and the recipient's own
 * number/account, one page at a time. Unlike Collections' payer phone, `destinationAccount` is
 * already shown unmasked in this table (`payout.destinationAccount`, `PayoutSummaryResponse`), so
 * it carries in the URL like any other filter here - rule 2 has nothing left to protect.
 */
export interface MerchantPayoutQuery {
  status: string;
  /** The merchant's own reference for the payout (`merchantTransactionId`); not case-sensitive. */
  merchantTransactionId: string;
  /** The payout's destination number/account, e.g. the M-Pesa number paid out to. */
  destinationAccount: string;
  page: number;
  size: number;
}

export const defaultMerchantPayoutQuery = (): MerchantPayoutQuery => ({
  status: "",
  merchantTransactionId: "",
  destinationAccount: "",
  page: 1,
  size: MERCHANT_PAYOUT_PAGE_SIZE,
});

/** The query from the Payouts page's search params; anything malformed falls back to its default. */
export function readMerchantPayoutQuery(params: SearchParams): MerchantPayoutQuery {
  const raw = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const status = raw("status");
  return {
    status: (PAYOUT_STATUSES as readonly string[]).includes(status) ? status : "",
    merchantTransactionId: readReference(raw, "merchantTransactionId"),
    destinationAccount: readReference(raw, "destinationAccount"),
    ...readPaging(raw, MERCHANT_PAYOUT_PAGE_SIZE),
  };
}

/** The Payouts page's URL for a query; defaults are left out. */
export function merchantPayoutsHref(query: MerchantPayoutQuery): string {
  const defaults = defaultMerchantPayoutQuery();
  const params = new URLSearchParams();
  if (query.status !== defaults.status) params.set("status", query.status);
  if (query.merchantTransactionId !== defaults.merchantTransactionId)
    params.set("merchantTransactionId", query.merchantTransactionId);
  if (query.destinationAccount !== defaults.destinationAccount)
    params.set("destinationAccount", query.destinationAccount);
  if (query.page !== defaults.page) params.set("page", String(query.page));
  if (query.size !== defaults.size) params.set("size", String(query.size));
  const text = params.toString();
  return `/merchant/payouts${text ? `?${text}` : ""}`;
}

/**
 * The statuses a merchant's own receipt can hold: SUSPENSE is left out, since a receipt still
 * waiting for allocation has no merchant yet and can never appear in this read (see
 * `ReceivedPaymentLookupService`).
 */
export const MERCHANT_RECEIPT_STATUSES = [
  "ALLOCATED",
  "REVERSAL_PENDING",
  "REFUNDED",
  "REVERSED",
] as const;

/**
 * The Collections page's filter: by status and the provider's own transaction ID, one page at a
 * time. The payer's phone number is a separate filter (`msisdn`, kept off this object): rule 2
 * keeps a phone search out of the URL, so it travels only through `searchMerchantCollectionsAction`.
 */
export interface MerchantReceiptQuery {
  status: string;
  providerTransactionId: string;
  page: number;
  size: number;
}

export const MERCHANT_RECEIPT_PAGE_SIZE = 10;

export const defaultMerchantReceiptQuery = (): MerchantReceiptQuery => ({
  status: "",
  providerTransactionId: "",
  page: 1,
  size: MERCHANT_RECEIPT_PAGE_SIZE,
});

/** The query from the Collections page's search params; anything malformed falls back to its default. */
export function readMerchantReceiptQuery(params: SearchParams): MerchantReceiptQuery {
  const raw = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const status = raw("status");
  return {
    status: (MERCHANT_RECEIPT_STATUSES as readonly string[]).includes(status) ? status : "",
    providerTransactionId: readReference(raw, "providerTransactionId"),
    ...readPaging(raw, MERCHANT_RECEIPT_PAGE_SIZE),
  };
}

/** The Collections page's URL for a query; defaults are left out. */
export function merchantCollectionsHref(query: MerchantReceiptQuery): string {
  const defaults = defaultMerchantReceiptQuery();
  const params = new URLSearchParams();
  if (query.status !== defaults.status) params.set("status", query.status);
  if (query.providerTransactionId !== defaults.providerTransactionId)
    params.set("providerTransactionId", query.providerTransactionId);
  if (query.page !== defaults.page) params.set("page", String(query.page));
  if (query.size !== defaults.size) params.set("size", String(query.size));
  const text = params.toString();
  return `/merchant/collections${text ? `?${text}` : ""}`;
}
