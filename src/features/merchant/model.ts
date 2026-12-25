import type { z } from "zod";
import type {
  merchantBalanceSchema,
  merchantPayoutRowSchema,
  merchantReceiptRowSchema,
} from "./schemas";

export type MerchantBalance = z.infer<typeof merchantBalanceSchema>;
export type MerchantPayoutRow = z.infer<typeof merchantPayoutRowSchema>;
export type MerchantReceiptRow = z.infer<typeof merchantReceiptRowSchema>;

/** The Overview page's three independent reads: one service down never hides the other two. */
export interface MerchantOverview {
  balances: MerchantBalance[];
  recentPayouts: MerchantPayoutRow[];
  recentCollections: MerchantReceiptRow[];
}

/** How many of the most recent payouts and collections the Overview page shows. */
export const RECENT_LIMIT = 5;
