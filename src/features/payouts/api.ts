import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema } from "@/lib/api/contracts";
import { withSessionApi } from "@/lib/api/session-api";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { eatDayToUtcRange } from "@/lib/time";
import type { PayoutsDashboard } from "./model";

// Typed client for the portal API's payouts dashboard (PAY-11). Every other payout read goes to
// payout-service itself (./service/api).

/** Whole-unit decimal strings (contract → Money): kept as strings, never parsed to numbers. */
const money = z.string().regex(/^\d+$/);

// Payouts dashboard (contract → Payouts dashboard, PAY-11): money parsed as whole-unit strings, so
// a float or a fraction is refused here whatever the transport did.
const dashboardMoney = z.object({ currency: z.string(), count: z.number().int(), amount: money });
const rate = z.number().int().min(0).max(10000).nullable();
/** The figures compared with the previous period. */
const dashboardFigures = z.object({
  paid_out: z.array(dashboardMoney.extend({ fee_amount: money })),
  success_rate: z.object({ success: z.number().int(), ended: z.number().int(), rate_bps: rate }),
  completion_seconds: z.object({
    count: z.number().int(),
    p50: z.number().int().nonnegative().nullable(),
    p95: z.number().int().nonnegative().nullable(),
  }),
});
const dashboardSchema = z.object({
  payouts: z.object({
    total: z.number().int(),
    by_status: z.record(z.string(), z.number().int()),
    by_rail: z.array(z.object({ rail: z.string(), count: z.number().int() })),
  }),
  provider_success: z.array(
    z.object({
      provider: z.object({ id: z.number(), code: z.string(), name: z.string() }),
      success: z.number().int(),
      failed: z.number().int(),
      returned: z.number().int(),
      unknown: z.number().int(),
      success_rate_bps: rate,
    })
  ),
  ...dashboardFigures.shape,
  failure_codes: z.array(z.object({ failure_code: z.string(), count: z.number().int() })),
  top_merchants: z.array(
    dashboardMoney.extend({ merchant_id: z.number(), merchant_name: z.string() })
  ),
  series: z.object({
    unit: z.enum(["hour", "day", "week"]),
    buckets: z.array(
      z.object({ start: z.string(), paid: z.array(dashboardMoney), success_rate_bps: rate })
    ),
  }),
  previous: dashboardFigures.extend({
    from: z.string(),
    to: z.string(),
    series: z.object({
      buckets: z.array(z.object({ start: z.string(), paid: z.array(dashboardMoney) })),
    }),
  }),
});

/** The BFF's dashboard as the view model; nothing is added up here. */
export function toPayoutsDashboard(data: z.infer<typeof dashboardSchema>): PayoutsDashboard {
  const money = ({ currency, count, amount }: z.infer<typeof dashboardMoney>) => ({
    currency,
    count,
    amount,
  });
  const toFigures = (row: z.infer<typeof dashboardFigures>) => ({
    paidOut: row.paid_out.map((item) => ({ ...money(item), feeAmount: item.fee_amount })),
    successRate: {
      success: row.success_rate.success,
      ended: row.success_rate.ended,
      rateBps: row.success_rate.rate_bps,
    },
    completionSeconds: row.completion_seconds,
  });
  return {
    payouts: {
      total: data.payouts.total,
      byStatus: data.payouts.by_status,
      byRail: data.payouts.by_rail,
    },
    providerSuccess: data.provider_success.map((row) => ({
      provider: row.provider,
      success: row.success,
      failed: row.failed,
      returned: row.returned,
      unknown: row.unknown,
      successRateBps: row.success_rate_bps,
    })),
    ...toFigures(data),
    failureCodes: data.failure_codes.map((row) => ({
      failureCode: row.failure_code,
      count: row.count,
    })),
    topMerchants: data.top_merchants.map((row) => ({
      ...money(row),
      merchantId: row.merchant_id,
      merchantName: row.merchant_name,
    })),
    series: {
      unit: data.series.unit,
      buckets: data.series.buckets.map((bucket) => ({
        start: bucket.start,
        paid: bucket.paid.map(money),
        successRateBps: bucket.success_rate_bps,
      })),
    },
    previous: {
      ...toFigures(data.previous),
      from: data.previous.from,
      to: data.previous.to,
      series: {
        buckets: data.previous.series.buckets.map((bucket) => ({
          start: bucket.start,
          paid: bucket.paid.map(money),
        })),
      },
    },
  };
}

export function createPayoutsApi(client: ApiClient, token: string) {
  async function get<T extends z.ZodType>(
    path: string,
    routeTemplate: ApiRouteTemplate,
    schema: T,
    query?: Record<string, string | number>
  ): Promise<z.infer<T> | null> {
    const reply = (await client.request(
      { method: "GET", path, routeTemplate, token, query },
      createEnvelopeSchema(z.unknown())
    )) as { resultCode: number; success: boolean; message: string; data: unknown };
    if (reply.resultCode === 404) return null;
    if (!reply.success || reply.data === null) throw new Error(reply.message);
    // Parsed here, whatever the transport did: an unmasked destination or a float amount is refused.
    return schema.parse(reply.data);
  }

  return {
    /** PAY-11: the BFF's figures for a period of EAT days (`to` inclusive), and the state now. */
    async dashboard(fromDay: string, toDay: string): Promise<PayoutsDashboard> {
      const data = await get(
        "/payouts/dashboard",
        "/payouts/dashboard",
        dashboardSchema,
        eatDayToUtcRange(fromDay, toDay)
      );
      if (!data) throw new Error("The payouts dashboard was not found");
      return toPayoutsDashboard(data);
    },
  };
}

const api = () => withSessionApi(createPayoutsApi);

/** Server-side reads for the payout pages. */
export const payoutsApi = {
  dashboard: async (fromDay: string, toDay: string) => (await api()).dashboard(fromDay, toDay),
};
