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
 * always live. The portal only reads its back-office reports (`/reports/**`), authenticated with
 * the dashboard key; it sends no identity and never writes, so nothing here can post to the
 * ledger.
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
    // Read-only: no finance-service route takes a write from the portal.
    writablePrefixes: [],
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
