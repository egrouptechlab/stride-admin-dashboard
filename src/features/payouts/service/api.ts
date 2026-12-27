import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { withPayoutServiceApi } from "@/lib/api/payout-service";
import { prettyExactJson } from "@/lib/exact-json";
import { eatDayToUtcRange } from "@/lib/time";
import type { PayoutsDashboard } from "../model";
import { envelope, read, type ServiceRead } from "@/features/collections/service/api";
import {
  isMobileDestination,
  maskSensitive,
  type ChargeQuery,
  type ChargeReport,
  type PayoutChargeRow,
  type PayoutPage,
  type PayoutQuery,
  type MadeReport,
  type PayoutRow,
  type ServiceFields,
} from "./model";

/*
 * payout-service's payout reads, called directly (lib/api/payout-service.ts). The list, its counts
 * and the charge report are the cross-merchant ops reports (`/ops/**`, dashboard key, `{ payload }`
 * envelope), and so is one payout with its attempts, charges and callbacks, and a merchant's payout
 * accounts. The merchant routes (`/payout/**`) answer only Finance, so nothing here calls them. Both page the Spring way (`content`,
 * `totalElements`, page numbers from 0). `destinationAccount` arrives already masked by
 * payout-service itself (`254712***678`) for a personal bank/I&M account, whole for a mobile
 * number or a paybill/till shortcode (rule 2) - this file never masks it. `maskSensitive` stays
 * for the raw-payload debug views below, which echo back whatever payout-service's own JSON holds
 * under field names this portal doesn't control.
 */

const text = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((value) => (value === null || value === undefined ? null : String(value)));

const recordSchema = z.record(z.string(), z.unknown());

const systemAccountSchema = z.object({
  payoutAccountId: z.number(),
  identifier: z.string(),
  name: z.string(),
  currencyCode: z.string(),
  providerCode: z.string(),
  accountStatus: z.string(),
  assignmentStatus: z.string(),
});

/** One payout source of the system merchant, as a platform payment's source picker needs it. */
export type SystemPayoutAccount = z.infer<typeof systemAccountSchema>;

/** The fields the list uses; the rest stay in the raw record. */
const payoutSchema = z
  .object({
    payoutId: z.union([z.string(), z.number()]).transform(String),
    status: z.string(),
    merchantTransactionId: text,
    merchantTransactionReference: text,
    reference: text,
    merchantId: z.number().int().nullish(),
    merchantTradingName: text,
    merchantCode: text,
    serviceCode: text,
    payoutAccountIdentifier: text,
    payoutAccountName: text,
    providerCode: text,
    providerName: text,
    providerRequestId: text,
    providerTransactionId: text,
    destinationType: text,
    destinationAccount: text,
    payoutType: text,
    method: text,
    phone: text,
    recipientIdentifier: text,
    recipientName: text,
    merchantBillRef: text,
    businessAccountRef: text,
    accountReference: text,
    amount: text,
    currency: text,
    customerCharges: text,
    merchantCharges: text,
    submittedAt: text,
    createdAt: text,
    completedAt: text,
    updatedAt: text,
    resultDescription: text,
    statusDescription: text,
  })
  .passthrough();

const springPage = <T extends z.ZodType>(item: T) =>
  z.object({
    content: z.array(item),
    totalElements: z.number().int(),
    // payout-service sends the page number (from 0) as `page`; Spring's own name is `number`.
    page: z.number().int().optional(),
    number: z.number().int().optional(),
    size: z.number().int().optional(),
  });

/**
 * The row the screens show: `destinationAccount` arrives already masked by payout-service for a
 * bank/I&M account, whole for a mobile number or a paybill/till shortcode - never masked here.
 */
function toRow(payout: z.output<typeof payoutSchema>): PayoutRow {
  const destinationType = payout.destinationType ?? payout.method;
  const phone =
    payout.phone ?? (isMobileDestination(destinationType) ? payout.destinationAccount : null);
  const account = payout.recipientIdentifier ?? payout.destinationAccount;
  return {
    payoutId: payout.payoutId,
    status: payout.status,
    merchantTransactionId: payout.merchantTransactionId ?? payout.merchantTransactionReference,
    reference: payout.reference,
    merchantId: payout.merchantId ?? null,
    merchantTradingName: payout.merchantTradingName,
    merchantCode: payout.merchantCode,
    serviceCode: payout.serviceCode,
    payoutAccountIdentifier: payout.payoutAccountIdentifier,
    payoutAccountName: payout.payoutAccountName,
    providerCode: payout.providerCode,
    providerName: payout.providerName,
    providerRequestId: payout.providerRequestId,
    providerTransactionId: payout.providerTransactionId,
    destinationType,
    payoutType: payout.payoutType,
    recipient: phone ?? account,
    recipientName: payout.recipientName,
    // The service's name for it has varied; the paybill account reference is not masked.
    merchantBillRef: payout.merchantBillRef ?? payout.businessAccountRef ?? payout.accountReference,
    amount: payout.amount,
    currency: payout.currency,
    customerCharges: payout.customerCharges,
    merchantCharges: payout.merchantCharges,
    createdAt: payout.createdAt,
    submittedAt: payout.submittedAt,
    completedAt: payout.completedAt,
    updatedAt: payout.updatedAt,
    resultDescription: payout.resultDescription ?? payout.statusDescription,
  };
}

function toPage<T>(
  page: { content: T[]; totalElements: number; page?: number; number?: number; size?: number },
  fallbackSize: number
): PayoutPage<T> {
  return {
    records: page.content,
    page: (page.page ?? page.number ?? 0) + 1,
    size: page.size ?? fallbackSize,
    total: page.totalElements,
  };
}

const chargeSchema = z.object({
  payoutPublicId: z.union([z.string(), z.number()]).transform(String),
  merchantTransactionReference: text,
  payoutStatus: text,
  merchantTradingName: text,
  merchantCode: text,
  serviceCode: text,
  chargeTypeCode: text,
  chargeTypeName: text,
  feePlanCode: text,
  feePlanName: text,
  paidBy: text,
  baseAmount: text,
  amount: text,
  payeeRef: text,
  ledgerAccountCode: text,
  currency: text,
  createdAt: text,
}) satisfies z.ZodType<PayoutChargeRow, unknown>;

/** The charge report: a page with the per-currency totals flattened in beside it. */
const chargeReportSchema = springPage(chargeSchema).extend({
  totals: z
    .array(z.object({ currency: z.string(), totalAmount: z.string() }))
    .nullish()
    .transform((totals) => totals ?? []),
});

/** `/ops/payouts` with the per-currency totals the made report reads, when the service sends them. */
const madeSchema = springPage(payoutSchema).extend({
  totals: z
    .array(
      z.object({
        currency: z.string(),
        totalAmount: z.string(),
        customerCharges: z.string().nullish(),
        merchantCharges: z.string().nullish(),
      })
    )
    .nullish(),
});

/** The list's query as `/ops/payouts` parameters (page numbers from 0, EAT days as they are). */
export function payoutParams(query: PayoutQuery, overrides: Partial<PayoutQuery> = {}) {
  const q = { ...query, ...overrides };
  return {
    status: q.status || undefined,
    destinationType: q.destinationType || undefined,
    payoutType: q.payoutType || undefined,
    merchantId: q.merchantId || undefined,
    payoutAccountIdentifier: q.payoutAccountIdentifier || undefined,
    merchantTransactionReference: q.merchantTransactionId || undefined,
    submittedFrom: q.fromDay || undefined,
    submittedTo: q.toDay || undefined,
    page: q.page - 1,
    size: q.size,
  };
}

/** Payouts made's parameters: paid ones only, bounded by the EAT days they were completed. */
export function madeParams(query: PayoutQuery) {
  const { submittedFrom, submittedTo, ...rest } = payoutParams(query, { status: "SUCCESS" });
  void submittedFrom;
  void submittedTo;
  return {
    ...rest,
    completedFrom: query.fromDay || undefined,
    completedTo: query.toDay || undefined,
  };
}

/** The charge report's query as `/ops/payouts/charges` parameters. */
export function chargeParams(query: ChargeQuery) {
  return {
    merchantId: query.merchantId || undefined,
    chargeTypeId: query.chargeTypeId || undefined,
    paidBy: query.paidBy || undefined,
    payoutStatus: query.payoutStatus || undefined,
    payoutPublicId: query.payoutPublicId || undefined,
    createdFrom: query.fromDay || undefined,
    createdTo: query.toDay || undefined,
    page: query.page - 1,
    size: query.size,
  };
}

/*
 * The Payouts overview (`GET /ops/payouts/dashboard`): payout-service counts and sums every
 * figure, per currency, as exact decimal strings; nothing is added up here.
 */
const exactAmount = z.string().regex(/^-?\d+(\.\d+)?$/);
const dashboardMoney = z.object({
  currency: z.string(),
  count: z.number().int(),
  amount: exactAmount,
});
const dashboardRate = z.number().int().min(0).max(10000).nullable();
const dashboardFigures = z.object({
  paidOut: z.array(dashboardMoney.extend({ feeAmount: exactAmount })),
  successRate: z.object({
    success: z.number().int(),
    ended: z.number().int(),
    rateBps: dashboardRate,
  }),
  completionSeconds: z.object({
    count: z.number().int(),
    p50: z.number().int().nonnegative().nullable(),
    p95: z.number().int().nonnegative().nullable(),
  }),
});
const dashboardBucket = z.object({ start: z.string(), paid: z.array(dashboardMoney) });
const opsDashboardSchema = dashboardFigures.extend({
  payouts: z.object({
    total: z.number().int(),
    byStatus: z.record(z.string(), z.number().int()),
  }),
  providerSuccess: z.array(
    z.object({
      provider: z.object({ id: z.number(), code: z.string(), name: z.string() }),
      success: z.number().int(),
      failed: z.number().int(),
      returned: z.number().int(),
      unknown: z.number().int(),
      successRateBps: dashboardRate,
    })
  ),
  failureCodes: z.array(z.object({ failureCode: z.string(), count: z.number().int() })),
  topMerchants: z.array(
    dashboardMoney.extend({ merchantId: z.number(), merchantName: z.string() })
  ),
  series: z.object({
    unit: z.enum(["hour", "day", "week"]),
    buckets: z.array(dashboardBucket.extend({ successRateBps: dashboardRate })),
  }),
  previous: dashboardFigures.extend({
    fromDay: z.string(),
    toDay: z.string(),
    series: z.object({ buckets: z.array(dashboardBucket) }),
  }),
});

const instant = (value: string) => new Date(value).toISOString();

/**
 * The service's dashboard as the overview's model. The previous period comes as EAT days; while
 * this period runs, payout-service compares it to the same elapsed time, so its end is cut there.
 */
export function toOpsDashboard(
  data: z.infer<typeof opsDashboardSchema>,
  fromDay: string,
  toDay: string,
  now: Date
): PayoutsDashboard {
  const period = eatDayToUtcRange(fromDay, toDay);
  const before = eatDayToUtcRange(data.previous.fromDay, data.previous.toDay);
  const elapsed = Math.min(now.getTime(), Date.parse(period.to)) - Date.parse(period.from);
  const cut = Math.min(Date.parse(before.from) + Math.max(0, elapsed), Date.parse(before.to));
  const money = ({ currency, count, amount }: z.infer<typeof dashboardMoney>) => ({
    currency,
    count,
    amount,
  });
  const figures = (row: z.infer<typeof dashboardFigures>) => ({
    paidOut: row.paidOut.map((item) => ({ ...money(item), feeAmount: item.feeAmount })),
    successRate: row.successRate,
    completionSeconds: row.completionSeconds,
  });
  return {
    ...figures(data),
    payouts: { total: data.payouts.total, byStatus: data.payouts.byStatus },
    providerSuccess: data.providerSuccess,
    failureCodes: data.failureCodes,
    topMerchants: data.topMerchants.map((row) => ({
      ...money(row),
      merchantId: row.merchantId,
      merchantName: row.merchantName,
    })),
    series: {
      unit: data.series.unit,
      buckets: data.series.buckets.map((bucket) => ({
        start: instant(bucket.start),
        paid: bucket.paid.map(money),
        successRateBps: bucket.successRateBps,
      })),
    },
    previous: {
      ...figures(data.previous),
      from: before.from,
      to: new Date(cut).toISOString(),
      series: {
        buckets: data.previous.series.buckets.map((bucket) => ({
          start: instant(bucket.start),
          paid: bucket.paid.map(money),
        })),
      },
    },
  };
}

export function createPayoutLookupApi(client: ApiClient, token: string) {
  /** A payout's sub-list (attempts, charges, callbacks), cross-merchant, masked. */
  const subList = (payoutId: string, leaf: "attempts" | "charges" | "callbacks") =>
    read(`GET /ops/payouts/{id}/${leaf}`, async () => {
      const body = await client.request(
        {
          method: "GET",
          path: `/ops/payouts/${encodeURIComponent(payoutId)}/${leaf}`,
          routeTemplate: `/ops/payouts/:payoutId/${leaf}`,
          token,
        },
        envelope(z.array(recordSchema))
      );
      return maskSensitive(body.payload) as ServiceFields[];
    });

  return {
    /** `GET /ops/payouts`: every merchant's payouts, filtered and paged by the service. */
    /**
     * Payouts made (`GET /ops/payouts?status=SUCCESS`): only the paid ones, whatever status the
     * query names, by the EAT days they were completed.
     */
    made(query: PayoutQuery): Promise<ServiceRead<MadeReport>> {
      return read("GET /ops/payouts", async () => {
        const body = await client.request(
          {
            method: "GET",
            path: "/ops/payouts",
            routeTemplate: "/ops/payouts",
            query: madeParams(query),
            token,
          },
          envelope(madeSchema)
        );
        const shaped = toPage(body.payload, query.size);
        return {
          page: { ...shaped, records: shaped.records.map(toRow) },
          totals: body.payload.totals
            ? body.payload.totals.map((total) => ({
                currency: total.currency,
                amount: total.totalAmount,
                customerCharges: total.customerCharges ?? null,
                merchantCharges: total.merchantCharges ?? null,
              }))
            : null,
        };
      });
    },

    list(query: PayoutQuery): Promise<ServiceRead<PayoutPage<PayoutRow>>> {
      return read("GET /ops/payouts", async () => {
        const body = await client.request(
          {
            method: "GET",
            path: "/ops/payouts",
            routeTemplate: "/ops/payouts",
            query: payoutParams(query),
            token,
          },
          envelope(springPage(payoutSchema))
        );
        const shaped = toPage(body.payload, query.size);
        return { ...shaped, records: shaped.records.map(toRow) };
      });
    },

    /** How many payouts match: one row requested, `totalElements` read. */
    count(query: PayoutQuery, status: string): Promise<ServiceRead<number>> {
      return read("GET /ops/payouts", async () => {
        const body = await client.request(
          {
            method: "GET",
            path: "/ops/payouts",
            routeTemplate: "/ops/payouts",
            query: { ...payoutParams(query, { status, page: 1 }), size: 1 },
            token,
          },
          envelope(springPage(z.unknown()))
        );
        return body.payload.totalElements;
      });
    },

    /** `GET /ops/payouts/charges`: the charges payouts carried, with per-currency totals. */
    charges(query: ChargeQuery): Promise<ServiceRead<ChargeReport>> {
      return read("GET /ops/payouts/charges", async () => {
        const body = await client.request(
          {
            method: "GET",
            path: "/ops/payouts/charges",
            routeTemplate: "/ops/payouts/charges",
            query: chargeParams(query),
            token,
          },
          envelope(chargeReportSchema)
        );
        return {
          page: toPage(body.payload, query.size),
          totals: body.payload.totals.map((total) => ({
            currency: total.currency,
            amount: total.totalAmount,
          })),
        };
      });
    },

    /** `GET /ops/payouts/{id}`: the row, and the payload as received with numbers masked. */
    payout(payoutId: string): Promise<ServiceRead<{ row: PayoutRow; body: string }>> {
      return read("GET /ops/payouts/{id}", async () => {
        const body = await client.request(
          {
            method: "GET",
            path: `/ops/payouts/${encodeURIComponent(payoutId)}`,
            routeTemplate: "/ops/payouts/:payoutId",
            token,
          },
          envelope(recordSchema)
        );
        return {
          row: toRow(payoutSchema.parse(body.payload)),
          body: prettyExactJson(JSON.stringify(maskSensitive(body.payload))),
        };
      });
    },

    attempts: (payoutId: string) => subList(payoutId, "attempts"),
    payoutCharges: (payoutId: string) => subList(payoutId, "charges"),
    callbacks: (payoutId: string) => subList(payoutId, "callbacks"),

    /** A merchant's payout sources (`GET /ops/payouts/accounts`), masked. */
    accounts(merchantId: number): Promise<ServiceRead<ServiceFields[]>> {
      return read("GET /ops/payouts/accounts", async () => {
        const body = await client.request(
          {
            method: "GET",
            path: "/ops/payouts/accounts",
            routeTemplate: "/ops/payouts/accounts",
            query: { merchantId },
            token,
          },
          envelope(z.array(recordSchema))
        );
        return maskSensitive(body.payload) as ServiceFields[];
      });
    },

    /**
     * The system merchant's payout sources (`GET /ops/payouts/accounts/system`): where a platform payment
     * can be paid from, each with its provider. Unlike {@link accounts} the identifier is not masked,
     * because Finance sends it to name the source; only the fields the portal needs are kept.
     */
    systemAccounts(): Promise<ServiceRead<SystemPayoutAccount[]>> {
      return read("GET /ops/payouts/accounts/system", async () => {
        const body = await client.request(
          {
            method: "GET",
            path: "/ops/payouts/accounts/system",
            routeTemplate: "/ops/payouts/accounts/system",
            token,
          },
          envelope(z.array(systemAccountSchema))
        );
        return body.payload;
      });
    },

    /** `GET /ops/payouts/dashboard`: the overview's figures for a period of EAT days. */
    dashboard(
      fromDay: string,
      toDay: string,
      now: Date = new Date()
    ): Promise<ServiceRead<PayoutsDashboard>> {
      return read("GET /ops/payouts/dashboard", async () => {
        const body = await client.request(
          {
            method: "GET",
            path: "/ops/payouts/dashboard",
            routeTemplate: "/ops/payouts/dashboard",
            query: { fromDay, toDay },
            token,
          },
          envelope(opsDashboardSchema)
        );
        return toOpsDashboard(body.payload, fromDay, toDay, now);
      });
    },

    /** Payouts stuck with an UNKNOWN provider outcome, across merchants, oldest first. */
    unknown(page: number, size: number): Promise<ServiceRead<PayoutPage<PayoutRow>>> {
      return read("GET /ops/payouts/unknown", async () => {
        const body = await client.request(
          {
            method: "GET",
            path: "/ops/payouts/unknown",
            routeTemplate: "/ops/payouts/unknown",
            query: { page: page - 1, size },
            token,
          },
          envelope(springPage(payoutSchema))
        );
        const shaped = toPage(body.payload, size);
        return { ...shaped, records: shaped.records.map(toRow) };
      });
    },
  };
}

export type PayoutLookupApi = ReturnType<typeof createPayoutLookupApi>;

/** payout-service's payout reads for the signed-in user. */
export const payoutLookupApi = () => withPayoutServiceApi(createPayoutLookupApi);
