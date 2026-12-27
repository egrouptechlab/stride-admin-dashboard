import "server-only";
import { createApiClient, type ApiClient } from "./client";
import {
  DirectServiceTransport,
  identitySettings,
  serviceBaseUrl,
  type DirectServiceSettings,
  type MerchantIdentity,
} from "./collection-service-transport";
import { readSessionToken } from "./session-api";

export type { MerchantIdentity };

/*
 * stride-finance-service (the ledger), called directly rather than through the portal BFF, and
 * always live. Reports (`/reports/**`) are read-only and authenticated with the dashboard key,
 * with no identity. Ops refunds (`/ops/refunds/**`), platform payments, adjustments and reversals
 * (`/ops/adjustments/**`, `/ops/entries/:id/reversal`) and float funding, withdrawal and
 * collection settlement (`/holds/*`) are the only writes: they carry the ops token
 * and the signed-in user as the actor (`X-User-Id`), and finance-service holds each refund for a
 * second person to decide.
 *
 * `/balance`, `/payouts` and `/collections/push` are the merchant portal's own: the signed-in
 * merchant's identity (`MerchantIdentity`), resolved from its session, travels as the gateway's
 * `X-User-*` headers exactly as its own direct API calls would send them. `/collections/push`
 * forwards to collection-service's `POST /charge` (an STK push request); unlike `/payouts`,
 * nothing is held, since receiving money never reserves the merchant's own balance the way paying
 * it out does.
 */

/** Money fields in finance-service reports: kept as exact decimal strings. */
export const FINANCE_EXACT_KEYS: ReadonlySet<string> = new Set([
  "amount",
  // Collection's own payment-request push answer, forwarded verbatim by POST /collections/push.
  "customerCharges",
  "customerAmount",
  "balance",
  "openingBalance",
  "closingBalance",
  "debit",
  "credit",
  "balanceAfter",
  "totalAmount",
  "totalDebit",
  "totalCredit",
  "debitSide",
  "creditSide",
  "difference",
  "storedBalance",
  "newestLineBalance",
  "available",
  "reserved",
  "total",
  "providerFee",
  "activeHoldAmount",
  "feeRevenue",
  "providerFeeExpense",
  "netRevenue",
  "exciseDuty",
  "partnerCommission",
  "providerBalance",
  "ledgerBalance",
  "ledgerBalanceThen",
  "differenceThen",
]);

export function financeServiceSettings(
  env: NodeJS.ProcessEnv = process.env,
  identity?: MerchantIdentity
): DirectServiceSettings {
  const timeout = Number(env.FINANCE_SERVICE_TIMEOUT_MS);
  return {
    label: "finance-service",
    envPrefix: "FINANCE_SERVICE",
    keyedPrefixes: ["/reports/"],
    // Reports are read-only; the ops routes take their own writes (see `ops`); a merchant's own
    // payout request and payment-request push are the only other writes.
    writablePrefixes: ["/payouts", "/collections/push"],
    ops: {
      prefixes: [
        "/ops/refunds",
        "/ops/platform-payments",
        "/ops/adjustments",
        "/ops/entries",
        "/holds/float-funding",
        "/holds/float-withdrawal",
        "/holds/collection-settlement",
      ],
      tokenHeader: "X-Finance-Ops-Token",
      token: env.FINANCE_SERVICE_OPS_TOKEN ?? "",
      tokenEnv: "FINANCE_SERVICE_OPS_TOKEN",
    },
    exactKeys: FINANCE_EXACT_KEYS,
    baseUrl: serviceBaseUrl(env.FINANCE_SERVICE_BASE_URL),
    timeoutMs: Number.isInteger(timeout) && timeout > 0 ? timeout : 10_000,
    ...identitySettings(identity),
    dashboardApiKey: env.FINANCE_SERVICE_DASHBOARD_API_KEY ?? "",
  };
}

/** A client whose every route goes to finance-service. */
export function createFinanceServiceClient(env: NodeJS.ProcessEnv = process.env): ApiClient {
  return createApiClient(new DirectServiceTransport(financeServiceSettings(env)));
}

/** Like `withSessionApi`, but bound to finance-service: still only for a signed-in user. */
export async function withFinanceServiceApi<T>(
  factory: (client: ApiClient, token: string) => T
): Promise<T> {
  const token = await readSessionToken();
  if (!token) throw new Error("Sign in required");
  return factory(createFinanceServiceClient(), token);
}

/** A client that poses as `identity`'s merchant for finance-service's own `/balance`, `/payouts`, `/collections/push`. */
export function createFinanceServiceClientForMerchant(
  identity: MerchantIdentity,
  env: NodeJS.ProcessEnv = process.env
): ApiClient {
  return createApiClient(new DirectServiceTransport(financeServiceSettings(env, identity)));
}

/** Like `withFinanceServiceApi`, but the request poses as `identity`'s merchant. */
export async function withFinanceServiceApiForMerchant<T>(
  identity: MerchantIdentity,
  factory: (client: ApiClient, token: string) => T
): Promise<T> {
  const token = await readSessionToken();
  if (!token) throw new Error("Sign in required");
  return factory(createFinanceServiceClientForMerchant(identity), token);
}
