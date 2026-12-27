import type { z } from "zod";
import { PAYOUT_STATUSES } from "@/features/payouts/service/model";
import type {
  merchantBalanceSchema,
  merchantPayoutAccountSchema,
  merchantPayoutChargeSchema,
  merchantPayoutPageSchema,
  merchantPayoutRowSchema,
  merchantPayoutSubmitSchema,
  merchantReceiptPageSchema,
  merchantReceiptRowSchema,
} from "./schemas";

export type MerchantBalance = z.infer<typeof merchantBalanceSchema>;
export type MerchantPayoutRow = z.infer<typeof merchantPayoutRowSchema>;
export type MerchantReceiptRow = z.infer<typeof merchantReceiptRowSchema>;
export type MerchantPayoutAccount = z.infer<typeof merchantPayoutAccountSchema>;
export type MerchantPayoutSubmitResult = z.infer<typeof merchantPayoutSubmitSchema>;
export type MerchantPayoutPage = z.infer<typeof merchantPayoutPageSchema>;
export type MerchantReceiptPage = z.infer<typeof merchantReceiptPageSchema>;
export type MerchantPayoutCharge = z.infer<typeof merchantPayoutChargeSchema>;

/** The Overview tab's two independent reads: one service down never hides the other. */
export interface MerchantOverview {
  recentPayouts: MerchantPayoutRow[];
  recentCollections: MerchantReceiptRow[];
}

/** How many of the most recent payouts and collections the Overview page shows. */
export const RECENT_LIMIT = 5;

/** The Payouts page's filter: by status, one page at a time, at a chosen page size. */
export interface MerchantPayoutQuery {
  status: string;
  page: number;
  size: number;
}

export const MERCHANT_PAYOUT_PAGE_SIZE = 10;

export const defaultMerchantPayoutQuery = (): MerchantPayoutQuery => ({
  status: "",
  page: 1,
  size: MERCHANT_PAYOUT_PAGE_SIZE,
});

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

/** The query from the Payouts page's search params; anything malformed falls back to its default. */
export function readMerchantPayoutQuery(params: SearchParams): MerchantPayoutQuery {
  const raw = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const status = raw("status");
  return {
    status: (PAYOUT_STATUSES as readonly string[]).includes(status) ? status : "",
    ...readPaging(raw, MERCHANT_PAYOUT_PAGE_SIZE),
  };
}

/** The Payouts page's URL for a query; defaults are left out. */
export function merchantPayoutsHref(query: MerchantPayoutQuery): string {
  const defaults = defaultMerchantPayoutQuery();
  const params = new URLSearchParams();
  if (query.status !== defaults.status) params.set("status", query.status);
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

/** The Collections page's filter: by status, one page at a time, at a chosen page size. */
export interface MerchantReceiptQuery {
  status: string;
  page: number;
  size: number;
}

export const MERCHANT_RECEIPT_PAGE_SIZE = 10;

export const defaultMerchantReceiptQuery = (): MerchantReceiptQuery => ({
  status: "",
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
    ...readPaging(raw, MERCHANT_RECEIPT_PAGE_SIZE),
  };
}

/** The Collections page's URL for a query; defaults are left out. */
export function merchantCollectionsHref(query: MerchantReceiptQuery): string {
  const defaults = defaultMerchantReceiptQuery();
  const params = new URLSearchParams();
  if (query.status !== defaults.status) params.set("status", query.status);
  if (query.page !== defaults.page) params.set("page", String(query.page));
  if (query.size !== defaults.size) params.set("size", String(query.size));
  const text = params.toString();
  return `/merchant/collections${text ? `?${text}` : ""}`;
}
