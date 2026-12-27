import "server-only";
import { z } from "zod";
import { envelope, read, type ServiceRead } from "@/features/collections/service/api";
import { refusal, type RefundWrite } from "@/features/finance/refunds-api";
import { createCollectionServiceClientForMerchant } from "@/lib/api/collection-service-transport";
import { createFinanceServiceClientForMerchant } from "@/lib/api/finance-service";
import { createPayoutServiceClientForMerchant } from "@/lib/api/payout-service";
import { requireMerchantIdentity } from "@/lib/auth/session-server";
import {
  RECENT_LIMIT,
  type MerchantBalance,
  type MerchantPayoutAccount,
  type MerchantPayoutCharge,
  type MerchantPayoutPage,
  type MerchantPayoutQuery,
  type MerchantPayoutRow,
  type MerchantPayoutSubmitResult,
  type MerchantReceiptPage,
  type MerchantReceiptQuery,
  type MerchantReceiptRow,
} from "./model";
import {
  merchantBalanceSchema,
  merchantPayoutAccountSchema,
  merchantPayoutChargeSchema,
  merchantPayoutPageSchema,
  merchantPayoutRowSchema,
  merchantPayoutSubmitSchema,
  merchantReceiptPageSchema,
  merchantReceiptRowSchema,
} from "./schemas";

/** The signed-in merchant's balance, by currency (MER-01 cards): shown at the top of every tab. */
export async function getMerchantBalances(): Promise<ServiceRead<MerchantBalance[]>> {
  const identity = await requireMerchantIdentity();
  const finance = createFinanceServiceClientForMerchant(identity);
  return read("GET /balance", async () => {
    const body = await finance.request(
      { method: "GET", path: "/balance", routeTemplate: "/balance" },
      envelope(z.array(merchantBalanceSchema))
    );
    return body.payload;
  });
}

/**
 * The signed-in merchant's most recent payouts and collections, for the Overview tab (MER-01):
 * two independent reads, each against the service that owns it, posing as the caller's own
 * resolved identity (`requireMerchantIdentity`). One service being down never hides what the
 * other answered.
 */
export async function getMerchantOverview(): Promise<{
  recentPayouts: ServiceRead<MerchantPayoutRow[]>;
  recentCollections: ServiceRead<MerchantReceiptRow[]>;
}> {
  const identity = await requireMerchantIdentity();
  const payout = createPayoutServiceClientForMerchant(identity);
  const collection = createCollectionServiceClientForMerchant(identity);

  const [recentPayouts, recentCollections] = await Promise.all([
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

  return { recentPayouts, recentCollections };
}

/** One page of the caller's own payouts (MER-02), filtered by status; newest first. */
export async function listMerchantPayouts(
  query: MerchantPayoutQuery
): Promise<ServiceRead<MerchantPayoutPage>> {
  const identity = await requireMerchantIdentity();
  const payout = createPayoutServiceClientForMerchant(identity);
  return read("GET /payout", () =>
    payout.request(
      {
        method: "GET",
        path: "/payout",
        routeTemplate: "/payout",
        query: {
          status: query.status || undefined,
          page: query.page - 1,
          size: query.size,
        },
      },
      merchantPayoutPageSchema
    )
  );
}

/** One page of the caller's own received payments (MER-03), filtered by status; newest first. */
export async function listMerchantCollections(
  query: MerchantReceiptQuery
): Promise<ServiceRead<MerchantReceiptPage>> {
  const identity = await requireMerchantIdentity();
  const collection = createCollectionServiceClientForMerchant(identity);
  return read("GET /payments/c2b", async () => {
    const body = await collection.request(
      {
        method: "GET",
        path: "/payments/c2b",
        routeTemplate: "/payments/c2b",
        query: {
          status: query.status || undefined,
          page: query.page - 1,
          size: query.size,
        },
      },
      envelope(merchantReceiptPageSchema)
    );
    return body.payload;
  });
}

/** One of the caller's own payouts by its ID, for the Payouts detail page. */
export async function getMerchantPayout(payoutId: string): Promise<ServiceRead<MerchantPayoutRow>> {
  const identity = await requireMerchantIdentity();
  const payout = createPayoutServiceClientForMerchant(identity);
  return read("GET /payout/:payoutId", () =>
    payout.request(
      { method: "GET", path: `/payout/${payoutId}`, routeTemplate: "/payout/:payoutId" },
      merchantPayoutRowSchema
    )
  );
}

/** The charges applied to one of the caller's own payouts at creation, for the Payouts detail page. */
export async function listMerchantPayoutCharges(
  payoutId: string
): Promise<ServiceRead<MerchantPayoutCharge[]>> {
  const identity = await requireMerchantIdentity();
  const payout = createPayoutServiceClientForMerchant(identity);
  return read("GET /payout/:payoutId/charges", () =>
    payout.request(
      {
        method: "GET",
        path: `/payout/${payoutId}/charges`,
        routeTemplate: "/payout/:payoutId/charges",
      },
      z.array(merchantPayoutChargeSchema)
    )
  );
}

/** One of the caller's own received payments by its public ID, for the Collections detail page. */
export async function getMerchantCollection(
  publicId: string
): Promise<ServiceRead<MerchantReceiptRow>> {
  const identity = await requireMerchantIdentity();
  const collection = createCollectionServiceClientForMerchant(identity);
  return read("GET /payments/c2b/:publicId", async () => {
    const body = await collection.request(
      {
        method: "GET",
        path: `/payments/c2b/${publicId}`,
        routeTemplate: "/payments/c2b/:publicId",
      },
      envelope(merchantReceiptRowSchema)
    );
    return body.payload;
  });
}

/** The caller's own payout sources, for the Initiate payout dialog's "Pay from" picker. */
export async function listMerchantPayoutAccounts(): Promise<ServiceRead<MerchantPayoutAccount[]>> {
  const identity = await requireMerchantIdentity();
  const payout = createPayoutServiceClientForMerchant(identity);
  return read("GET /payout/accounts", () =>
    payout.request(
      { method: "GET", path: "/payout/accounts", routeTemplate: "/payout/accounts" },
      z.array(merchantPayoutAccountSchema)
    )
  );
}

/**
 * Submits a payout request as the caller's own merchant (Finance's `POST /payouts`, straight
 * through: no approval step). Finance's own answer — an insufficient balance, a changed replay,
 * or Payout's own refusal of the quote — keeps its status, code and words; anything else (a
 * timeout, no connection, a reply the schema can't read) never reaches the caller as raw
 * transport text.
 */
export async function submitMerchantPayout(
  body: Record<string, unknown>
): Promise<RefundWrite<MerchantPayoutSubmitResult>> {
  try {
    const identity = await requireMerchantIdentity();
    const finance = createFinanceServiceClientForMerchant(identity);
    const data = await finance.request(
      { method: "POST", path: "/payouts", routeTemplate: "/payouts", body },
      merchantPayoutSubmitSchema
    );
    return { ok: true, data };
  } catch (error) {
    return refusal(error, "/payouts", "merchant-payouts");
  }
}
