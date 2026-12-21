import "server-only";
import { createApiClient, type ApiClient } from "./client";
import {
  DirectServiceTransport,
  serviceBaseUrl,
  type DirectServiceSettings,
} from "./collection-service-transport";
import { readSessionToken } from "./session-api";

/*
 * stride-finance-service (the ledger), called directly rather than through the portal BFF, and
 * always live. Reports (`/reports/**`) are read-only and authenticated with the dashboard key,
 * with no identity. Ops refunds (`/ops/refunds/**`), platform payments, adjustments and reversals
 * (`/ops/adjustments/**`, `/ops/entries/:id/reversal`) and float funding, withdrawal and
 * collection settlement (`/holds/*`) are the only writes: they carry the ops token
 * and the signed-in user as the actor (`X-User-Id`), and finance-service holds each refund for a
 * second person to decide. Department wallets (`/wallets/**`) are different: Finance accepts only
 * Identity's signed grants for the `psp.finance` audience, so the transport exchanges the user's
 * session for one (`signed` below) and sends no ops token or dashboard key.
 */

/** Money fields in finance-service reports: kept as exact decimal strings. */
export const FINANCE_EXACT_KEYS: ReadonlySet<string> = new Set([
  "amount",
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
  env: NodeJS.ProcessEnv = process.env
): DirectServiceSettings {
  const timeout = Number(env.FINANCE_SERVICE_TIMEOUT_MS);
  return {
    label: "finance-service",
    envPrefix: "FINANCE_SERVICE",
    keyedPrefixes: ["/reports/"],
    // Reports are read-only; the ops routes take their own writes (see `ops`).
    writablePrefixes: [],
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
    // Wallet routes take no ops token: Finance verifies Identity's signed grants for `psp.finance`.
    signed: {
      prefixes: ["/wallets"],
      audience: "psp.finance",
      identityBaseUrl: serviceBaseUrl(env.IDENTITY_API_BASE_URL),
      identityTimeoutMs:
        Number(env.IDENTITY_API_TIMEOUT_MS) > 0 ? Number(env.IDENTITY_API_TIMEOUT_MS) : 10_000,
    },
    exactKeys: FINANCE_EXACT_KEYS,
    baseUrl: serviceBaseUrl(env.FINANCE_SERVICE_BASE_URL),
    timeoutMs: Number.isInteger(timeout) && timeout > 0 ? timeout : 10_000,
    userId: "",
    roles: "",
    organisationId: "",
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
