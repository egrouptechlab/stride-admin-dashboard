import "server-only";
import { createApiClient, type ApiClient } from "./client";
import {
  DirectServiceTransport,
  serviceBaseUrl,
  type DirectServiceSettings,
} from "./collection-service-transport";
import { readSessionToken } from "./session-api";

/*
 * payout-service, called directly rather than through the portal BFF, and always live. Every read
 * goes to its `/config/**` and `/ops/**` routes, which take the dashboard key. The merchant routes
 * (`/payout/**`) answer only Finance's token, so nothing here calls them; the transport would send
 * them the gateway's identity headers from settings, and stays read-only: a POST to `/payout`
 * would send real money.
 */

/** Money and rate fields in payout-service responses: kept as exact decimal strings. */
const EXACT_KEYS: ReadonlySet<string> = new Set([
  "amount",
  "baseAmount",
  "totalAmount",
  "customerCharges",
  "merchantCharges",
  "chargeAmount",
  "totalCharges",
  "netAmount",
  "transactionAmount",
  "minAmount",
  "maxAmount",
  "dailyLimit",
  "approvalThreshold",
  "fixedFee",
  "feePercent",
  "minFee",
  "maxFee",
]);

export function payoutServiceSettings(env: NodeJS.ProcessEnv = process.env): DirectServiceSettings {
  const timeout = Number(env.PAYOUT_SERVICE_TIMEOUT_MS);
  return {
    label: "payout-service",
    envPrefix: "PAYOUT_SERVICE",
    keyedPrefixes: ["/config/", "/ops/"],
    writablePrefixes: ["/config/"],
    exactKeys: EXACT_KEYS,
    grants: { roleGrants: [] },
    baseUrl: serviceBaseUrl(env.PAYOUT_SERVICE_BASE_URL),
    timeoutMs: Number.isInteger(timeout) && timeout > 0 ? timeout : 10_000,
    userId: env.PAYOUT_SERVICE_USER_ID || "1",
    roles: env.PAYOUT_SERVICE_ROLES || "ROLE_MERCHANT",
    organisationId: env.PAYOUT_SERVICE_ORGANISATION_ID || "1",
    dashboardApiKey: env.PAYOUT_SERVICE_DASHBOARD_API_KEY ?? "",
  };
}

/** A client whose every route goes to payout-service. */
export function createPayoutServiceClient(env: NodeJS.ProcessEnv = process.env): ApiClient {
  return createApiClient(new DirectServiceTransport(payoutServiceSettings(env)));
}

/** Like `withSessionApi`, but bound to payout-service. */
export async function withPayoutServiceApi<T>(
  factory: (client: ApiClient, token: string) => T
): Promise<T> {
  const token = await readSessionToken();
  if (!token) throw new Error("Sign in required");
  return factory(createPayoutServiceClient(), token);
}
