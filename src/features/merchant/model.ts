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

/** The Overview page's three independent reads: one service down never hides the other two. */
export interface MerchantOverview {
  balances: MerchantBalance[];
  recentPayouts: MerchantPayoutRow[];
  recentCollections: MerchantReceiptRow[];
}

/** How many of the most recent payouts and collections the Overview page shows. */
export const RECENT_LIMIT = 5;

/** The Payouts page's filter: by status, one page at a time. */
export interface MerchantPayoutQuery {
  status: string;
  page: number;
}

export const MERCHANT_PAYOUT_PAGE_SIZE = 10;

export const defaultMerchantPayoutQuery = (): MerchantPayoutQuery => ({ status: "", page: 1 });

type SearchParams = Record<string, string | string[] | undefined>;

/** The query from the Payouts page's search params; anything malformed falls back to its default. */
export function readMerchantPayoutQuery(params: SearchParams): MerchantPayoutQuery {
  const raw = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const status = raw("status");
  const page = Number(raw("page"));
  return {
    status: (PAYOUT_STATUSES as readonly string[]).includes(status) ? status : "",
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** The Payouts page's URL for a query; defaults are left out. */
export function merchantPayoutsHref(query: MerchantPayoutQuery): string {
  const defaults = defaultMerchantPayoutQuery();
  const params = new URLSearchParams();
  if (query.status !== defaults.status) params.set("status", query.status);
  if (query.page !== defaults.page) params.set("page", String(query.page));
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

/** The Collections page's filter: by status, one page at a time. */
export interface MerchantReceiptQuery {
  status: string;
  page: number;
}

export const MERCHANT_RECEIPT_PAGE_SIZE = 10;

export const defaultMerchantReceiptQuery = (): MerchantReceiptQuery => ({ status: "", page: 1 });

/** The query from the Collections page's search params; anything malformed falls back to its default. */
export function readMerchantReceiptQuery(params: SearchParams): MerchantReceiptQuery {
  const raw = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const status = raw("status");
  const page = Number(raw("page"));
  return {
    status: (MERCHANT_RECEIPT_STATUSES as readonly string[]).includes(status) ? status : "",
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** The Collections page's URL for a query; defaults are left out. */
export function merchantCollectionsHref(query: MerchantReceiptQuery): string {
  const defaults = defaultMerchantReceiptQuery();
  const params = new URLSearchParams();
  if (query.status !== defaults.status) params.set("status", query.status);
  if (query.page !== defaults.page) params.set("page", String(query.page));
  const text = params.toString();
  return `/merchant/collections${text ? `?${text}` : ""}`;
}
