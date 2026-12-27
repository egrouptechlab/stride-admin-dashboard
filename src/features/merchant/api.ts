import "server-only";
import { z } from "zod";
import { envelope, read, type ServiceRead } from "@/features/collections/service/api";
import { refusal, type RefundWrite } from "@/features/finance/refunds-api";
import { createCollectionServiceClientForMerchant } from "@/lib/api/collection-service-transport";
import { createFinanceServiceClientForMerchant } from "@/lib/api/finance-service";
import { overviewPeriods, type DayRange, type OverviewSelection } from "@/lib/day-range";
import { sumMoney } from "@/lib/money";
import { PAYOUT_STATUSES } from "@/features/payouts/service/model";
import { createPayoutServiceClientForMerchant } from "@/lib/api/payout-service";
import { requireMerchantIdentity } from "@/lib/auth/session-server";
import {
  ACTIVITY_SAMPLE_PAGE_SIZE,
  ACTIVITY_SAMPLE_PAGES,
  MERCHANT_RECEIPT_STATUSES,
  RECENT_LIMIT,
  type MerchantActivity,
  type MerchantBalance,
  type MerchantCollectionAccount,
  type MerchantCollectionPushResult,
  type MerchantPayoutAccount,
  type MerchantPayoutCharge,
  type MerchantPayoutPage,
  type MerchantPayoutQuery,
  type MerchantPayoutRow,
  type MerchantPayoutService,
  type MerchantPayoutSubmitResult,
  type MerchantReceiptPage,
  type MerchantReceiptQuery,
  type MerchantReceiptRow,
  type MerchantService,
  type PeriodAmount,
  type PeriodTotal,
  type StatusCount,
  type TotalStat,
} from "./model";
import {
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

/** One page of the caller's own payouts (MER-02), filtered by status/reference; newest first. */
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
          merchantTransactionId: query.merchantTransactionId || undefined,
          destinationAccount: query.destinationAccount || undefined,
          page: query.page - 1,
          size: query.size,
        },
      },
      merchantPayoutPageSchema
    )
  );
}

/**
 * One page of the caller's own received payments (MER-03), filtered by status/reference; newest
 * first. `msisdn` (the payer's phone) is never sent from here: it is a separate, non-URL filter
 * (rule 2), read only by `searchMerchantCollectionsAction`.
 */
export async function listMerchantCollections(
  query: MerchantReceiptQuery
): Promise<ServiceRead<MerchantReceiptPage>> {
  return fetchMerchantCollections(query, undefined);
}

/**
 * The caller's own received payments matching a payer's phone number, for the Collections tab's
 * mobile-number filter. Posted by `searchMerchantCollectionsAction`, never read from the URL.
 */
export async function searchMerchantCollectionsByPhone(
  msisdn: string,
  query: MerchantReceiptQuery
): Promise<ServiceRead<MerchantReceiptPage>> {
  return fetchMerchantCollections(query, msisdn);
}

async function fetchMerchantCollections(
  query: MerchantReceiptQuery,
  msisdn: string | undefined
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
          providerTransactionId: query.providerTransactionId || undefined,
          msisdn: msisdn || undefined,
          page: query.page - 1,
          size: query.size,
        },
      },
      envelope(merchantReceiptPageSchema)
    );
    return body.payload;
  });
}

/**
 * The caller's total payouts and collections (MER-01 cards): each service's own exact
 * `totalElements`/`totalRecords`, all-time, and the money summed over the newest rows actually read
 * for it (up to `ACTIVITY_SAMPLE_PAGES` pages, never a sum invented beyond that; the card says when
 * the total covers fewer than the all-time count). One service being down never hides what the
 * other answered.
 */
export async function getMerchantStats(): Promise<{
  totalPayouts: ServiceRead<TotalStat>;
  totalCollections: ServiceRead<TotalStat>;
}> {
  const identity = await requireMerchantIdentity();
  const payout = createPayoutServiceClientForMerchant(identity);
  const collection = createCollectionServiceClientForMerchant(identity);

  const [payoutTotal, collectionTotal] = await Promise.all([
    readPayoutPeriod(payout),
    readCollectionPeriod(collection),
  ]);

  const totalPayouts: ServiceRead<TotalStat> = !payoutTotal.ok
    ? payoutTotal
    : {
        ok: true,
        data: {
          count: payoutTotal.data.total,
          amounts: payoutTotal.data.amounts,
          coverage: payoutTotal.data.coverage,
        },
      };
  const totalCollections: ServiceRead<TotalStat> = !collectionTotal.ok
    ? collectionTotal
    : {
        ok: true,
        data: {
          count: collectionTotal.data.total,
          amounts: collectionTotal.data.amounts,
          coverage: collectionTotal.data.coverage,
        },
      };

  return { totalPayouts, totalCollections };
}

/** Every status's exact count, from the same one-row reads `getMerchantStats` uses, per status. */
async function countByStatus(
  statuses: readonly string[],
  count: (status: string) => Promise<ServiceRead<number>>
): Promise<ServiceRead<StatusCount[]>> {
  const reads = await Promise.all(statuses.map((status) => count(status)));
  const failed = reads.find((item): item is Extract<ServiceRead<number>, { ok: false }> => !item.ok);
  if (failed) return failed;
  return {
    ok: true,
    data: statuses.map((status, index) => ({
      status,
      count: (reads[index] as { ok: true; data: number }).data,
    })),
  };
}

/**
 * Every payout and collection status's own count (MER-01 charts): one one-row read per status, so
 * each slice is the service's own exact total for that status, never estimated from a page of
 * rows. With `range`, each read is also narrowed to that period (`submittedFrom`/`submittedTo` for
 * payouts, `receivedFrom`/`receivedTo` for collections), for the Overview tab's period filter;
 * without it, the breakdown is all-time.
 */
export async function getMerchantStatusBreakdown(range?: DayRange): Promise<{
  payouts: ServiceRead<StatusCount[]>;
  collections: ServiceRead<StatusCount[]>;
}> {
  const identity = await requireMerchantIdentity();
  const payout = createPayoutServiceClientForMerchant(identity);
  const collection = createCollectionServiceClientForMerchant(identity);

  const [payouts, collections] = await Promise.all([
    countByStatus(PAYOUT_STATUSES, (status) =>
      read("GET /payout", async () => {
        const body = await payout.request(
          {
            method: "GET",
            path: "/payout",
            routeTemplate: "/payout",
            query: {
              status,
              submittedFrom: range?.fromDay,
              submittedTo: range?.toDay,
              page: 0,
              size: 1,
            },
          },
          merchantPayoutPageSchema
        );
        return body.totalElements;
      })
    ),
    countByStatus(MERCHANT_RECEIPT_STATUSES, (status) =>
      read("GET /payments/c2b", async () => {
        const body = await collection.request(
          {
            method: "GET",
            path: "/payments/c2b",
            routeTemplate: "/payments/c2b",
            query: {
              status,
              receivedFrom: range?.fromDay,
              receivedTo: range?.toDay,
              page: 0,
              size: 1,
            },
          },
          envelope(merchantReceiptPageSchema)
        );
        return body.payload.totalRecords;
      })
    ),
  ]);

  return { payouts, collections };
}

/** Decimal amounts grouped by currency and summed exactly, one entry per currency seen. */
function groupAmounts<Row>(
  rows: readonly Row[],
  currencyOf: (row: Row) => string,
  amountOf: (row: Row) => string | null
): PeriodAmount[] {
  const byCurrency = new Map<string, (string | null)[]>();
  for (const row of rows) {
    const currencyCode = currencyOf(row);
    const amounts = byCurrency.get(currencyCode) ?? [];
    amounts.push(amountOf(row));
    byCurrency.set(currencyCode, amounts);
  }
  return [...byCurrency.entries()].map(([currencyCode, amounts]) => ({
    currencyCode,
    amount: sumMoney(amounts),
  }));
}

/**
 * Up to `ACTIVITY_SAMPLE_PAGES` pages (newest first) of the caller's own payouts submitted in
 * `range` (every payout, newest first, when `range` is left out), and the service's exact count
 * for it: the Overview tab's period total, or (with no range) the all-time stat card's total.
 */
async function readPayoutPeriod(
  payout: ReturnType<typeof createPayoutServiceClientForMerchant>,
  range?: DayRange
): Promise<ServiceRead<{ total: number; amounts: PeriodAmount[]; coverage: [number, number] }>> {
  return read("GET /payout", async () => {
    const page = (index: number) =>
      payout.request(
        {
          method: "GET",
          path: "/payout",
          routeTemplate: "/payout",
          query: {
            submittedFrom: range?.fromDay,
            submittedTo: range?.toDay,
            page: index,
            size: ACTIVITY_SAMPLE_PAGE_SIZE,
          },
        },
        merchantPayoutPageSchema
      );
    const first = await page(0);
    const pages = Math.min(first.totalPages, ACTIVITY_SAMPLE_PAGES);
    const more = await Promise.all(
      Array.from({ length: Math.max(pages - 1, 0) }, (_, index) => page(index + 1))
    );
    const rows = [first, ...more].flatMap((body) => body.content);
    return {
      total: first.totalElements,
      amounts: groupAmounts(
        rows,
        (row) => row.currency,
        (row) => row.amount
      ),
      coverage: [rows.length, first.totalElements],
    };
  });
}

/**
 * Up to `ACTIVITY_SAMPLE_PAGES` pages (newest first) of the caller's own collections received in
 * `range` (every collection, newest first, when `range` is left out), and the service's exact
 * count for it: the Overview tab's period total, or (with no range) the all-time stat card's total.
 */
async function readCollectionPeriod(
  collection: ReturnType<typeof createCollectionServiceClientForMerchant>,
  range?: DayRange
): Promise<ServiceRead<{ total: number; amounts: PeriodAmount[]; coverage: [number, number] }>> {
  return read("GET /payments/c2b", async () => {
    const page = (index: number) =>
      collection
        .request(
          {
            method: "GET",
            path: "/payments/c2b",
            routeTemplate: "/payments/c2b",
            query: {
              receivedFrom: range?.fromDay,
              receivedTo: range?.toDay,
              page: index,
              size: ACTIVITY_SAMPLE_PAGE_SIZE,
            },
          },
          envelope(merchantReceiptPageSchema)
        )
        .then((body) => body.payload);
    const first = await page(0);
    const pages = Math.min(first.totalPages, ACTIVITY_SAMPLE_PAGES);
    const more = await Promise.all(
      Array.from({ length: Math.max(pages - 1, 0) }, (_, index) => page(index + 1))
    );
    const rows = [first, ...more].flatMap((body) => body.records);
    return {
      total: first.totalRecords,
      amounts: groupAmounts(
        rows,
        (row) => row.currencyCode,
        (row) => row.amount
      ),
      coverage: [rows.length, first.totalRecords],
    };
  });
}

/**
 * A count read against the previous period alone, to show the current period's change;
 * `undefined` (not a fake zero) when that read itself failed, so the change is left unshown rather
 * than invented.
 */
async function readPreviousCount(
  run: () => Promise<ServiceRead<number>>
): Promise<number | undefined> {
  const result = await run();
  return result.ok ? result.data : undefined;
}

/**
 * The Overview tab's period-filtered activity (MER-01): how many payouts and collections fell in
 * the chosen period and the money summed over the rows read for it (never estimated — see
 * `readPayoutPeriod`/`readCollectionPeriod`), each against the previous period's own exact count,
 * plus each side's own status breakdown for the same period. One side failing never hides the
 * other.
 */
export async function getMerchantActivity(
  selection: OverviewSelection,
  now: Date = new Date()
): Promise<MerchantActivity> {
  const { period, previous } = overviewPeriods(selection, now);
  const identity = await requireMerchantIdentity();
  const payout = createPayoutServiceClientForMerchant(identity);
  const collection = createCollectionServiceClientForMerchant(identity);

  const [payoutPeriod, collectionPeriod, previousPayouts, previousCollections, breakdown] =
    await Promise.all([
      readPayoutPeriod(payout, period),
      readCollectionPeriod(collection, period),
      readPreviousCount(() =>
        read("GET /payout", async () => {
          const body = await payout.request(
            {
              method: "GET",
              path: "/payout",
              routeTemplate: "/payout",
              query: {
                submittedFrom: previous.fromDay,
                submittedTo: previous.toDay,
                page: 0,
                size: 1,
              },
            },
            merchantPayoutPageSchema
          );
          return body.totalElements;
        })
      ),
      readPreviousCount(() =>
        read("GET /payments/c2b", async () => {
          const body = await collection.request(
            {
              method: "GET",
              path: "/payments/c2b",
              routeTemplate: "/payments/c2b",
              query: {
                receivedFrom: previous.fromDay,
                receivedTo: previous.toDay,
                page: 0,
                size: 1,
              },
            },
            envelope(merchantReceiptPageSchema)
          );
          return body.payload.totalRecords;
        })
      ),
      getMerchantStatusBreakdown(period),
    ]);

  const payouts: ServiceRead<PeriodTotal> = !payoutPeriod.ok
    ? payoutPeriod
    : {
        ok: true,
        data: {
          count: payoutPeriod.data.total,
          previousCount: previousPayouts,
          amounts: payoutPeriod.data.amounts,
          coverage: payoutPeriod.data.coverage,
        },
      };
  const collections: ServiceRead<PeriodTotal> = !collectionPeriod.ok
    ? collectionPeriod
    : {
        ok: true,
        data: {
          count: collectionPeriod.data.total,
          previousCount: previousCollections,
          amounts: collectionPeriod.data.amounts,
          coverage: collectionPeriod.data.coverage,
        },
      };

  return {
    preset: selection.preset,
    period,
    previous,
    generatedAt: now.toISOString(),
    payouts,
    collections,
    payoutsByStatus: breakdown.payouts,
    collectionsByStatus: breakdown.collections,
  };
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

/** The caller's own payout services, for the Initiate payout dialog's "Service code" picker. */
export async function listMerchantPayoutServices(): Promise<ServiceRead<MerchantPayoutService[]>> {
  const identity = await requireMerchantIdentity();
  const payout = createPayoutServiceClientForMerchant(identity);
  return read("GET /payout/services", () =>
    payout.request(
      { method: "GET", path: "/payout/services", routeTemplate: "/payout/services" },
      z.array(merchantPayoutServiceSchema)
    )
  );
}

/** The caller's own services, for the Request a payment dialog's "Service code" picker. */
export async function listMerchantServices(): Promise<ServiceRead<MerchantService[]>> {
  const identity = await requireMerchantIdentity();
  const collection = createCollectionServiceClientForMerchant(identity);
  return read("GET /charge/services", async () => {
    const body = await collection.request(
      { method: "GET", path: "/charge/services", routeTemplate: "/charge/services" },
      envelope(z.array(merchantServiceSchema))
    );
    return body.payload;
  });
}

/** The caller's own paybill/till links, for the Request a payment dialog's account picker. */
export async function listMerchantCollectionAccounts(): Promise<
  ServiceRead<MerchantCollectionAccount[]>
> {
  const identity = await requireMerchantIdentity();
  const collection = createCollectionServiceClientForMerchant(identity);
  return read("GET /charge/accounts", async () => {
    const body = await collection.request(
      { method: "GET", path: "/charge/accounts", routeTemplate: "/charge/accounts" },
      envelope(z.array(merchantCollectionAccountSchema))
    );
    return body.payload;
  });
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

/**
 * Requests a payment-request push (M-Pesa STK) as the caller's own merchant (Finance's
 * `POST /collections/push`, straight through to collection-service's `POST /charge`; no approval
 * step). Collection's own answer — an eligibility refusal, a priced charge, a replay — keeps its
 * status, code and words; anything else (a timeout, no connection, a reply the schema can't read)
 * never reaches the caller as raw transport text. Finance forwards Collection's response body
 * verbatim, and Collection wraps every reply (this write included) in its own envelope like every
 * other route, so the result is read the same way as any other collection-service call.
 */
export async function requestMerchantCollectionPush(
  body: Record<string, unknown>
): Promise<RefundWrite<MerchantCollectionPushResult>> {
  try {
    const identity = await requireMerchantIdentity();
    const finance = createFinanceServiceClientForMerchant(identity);
    const reply = await finance.request(
      { method: "POST", path: "/collections/push", routeTemplate: "/collections/push", body },
      envelope(merchantCollectionPushSchema)
    );
    return { ok: true, data: reply.payload };
  } catch (error) {
    return refusal(error, "/collections/push", "merchant-collections");
  }
}
