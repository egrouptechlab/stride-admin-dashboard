import "server-only";
import { z } from "zod";
import { envelope, read, type ServiceRead } from "@/features/collections/service/api";
import { createCollectionServiceClientForMerchant } from "@/lib/api/collection-service-transport";
import { createFinanceServiceClientForMerchant } from "@/lib/api/finance-service";
import { createPayoutServiceClientForMerchant } from "@/lib/api/payout-service";
import { requireMerchantIdentity } from "@/lib/auth/session-server";
import {
  RECENT_LIMIT,
  type MerchantBalance,
  type MerchantPayoutRow,
  type MerchantReceiptRow,
} from "./model";
import {
  merchantBalanceSchema,
  merchantPayoutPageSchema,
  merchantReceiptPageSchema,
} from "./schemas";

/**
 * The signed-in merchant's balance and its most recent payouts and collections, for the Overview
 * page (MER-01): three independent reads, each against the service that owns it, posing as the
 * caller's own resolved identity (`requireMerchantIdentity`). One service being down never hides
 * what the other two answered.
 */
export async function getMerchantOverview(): Promise<{
  balances: ServiceRead<MerchantBalance[]>;
  recentPayouts: ServiceRead<MerchantPayoutRow[]>;
  recentCollections: ServiceRead<MerchantReceiptRow[]>;
}> {
  const identity = await requireMerchantIdentity();
  const finance = createFinanceServiceClientForMerchant(identity);
  const payout = createPayoutServiceClientForMerchant(identity);
  const collection = createCollectionServiceClientForMerchant(identity);

  const [balances, recentPayouts, recentCollections] = await Promise.all([
    read("GET /balance", async () => {
      const body = await finance.request(
        { method: "GET", path: "/balance", routeTemplate: "/balance" },
        envelope(z.array(merchantBalanceSchema))
      );
      return body.payload;
    }),
    read("GET /payout", async () => {
      const body = await payout.request(
        {
          method: "GET",
          path: "/payout",
          routeTemplate: "/payout",
          query: { page: 0, size: RECENT_LIMIT },
        },
        merchantPayoutPageSchema
      );
      return body.content;
    }),
    read("GET /payments/c2b", async () => {
      const body = await collection.request(
        {
          method: "GET",
          path: "/payments/c2b",
          routeTemplate: "/payments/c2b",
          query: { page: 0, size: RECENT_LIMIT },
        },
        envelope(merchantReceiptPageSchema)
      );
      return body.payload.records;
    }),
  ]);

  return { balances, recentPayouts, recentCollections };
}
