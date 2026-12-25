import "server-only";
import { createApiClient, type ApiClient } from "./client";
import {
  DirectServiceTransport,
  serviceBaseUrl,
  type DirectServiceSettings,
  type MerchantIdentity,
} from "./collection-service-transport";
import { readSessionToken } from "./session-api";

export type { MerchantIdentity };

/*
 * payout-service, called directly rather than through the portal BFF, and always live. Every ops
 * read goes to its `/config/**` and `/ops/**` routes, which take the dashboard key. `POST /payout`
 * answers only Finance's token, so nothing here ever sends it: that would send real money, and the
 * transport stays read-only for every route but `/config/**`. `GET /payout` and below are the
 * merchant portal's own reads of its payouts, posing as the signed-in merchant
 * (`createPayoutServiceClientForMerchant`) exactly as its own direct API calls would.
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

export function payoutServiceSettings(
  env: NodeJS.ProcessEnv = process.env,
  identity?: MerchantIdentity
): DirectServiceSettings {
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
    userId: identity ? String(identity.userId) : env.PAYOUT_SERVICE_USER_ID || "1",
    roles: identity ? identity.roles : env.PAYOUT_SERVICE_ROLES || "ROLE_MERCHANT",
    organisationId: identity
      ? String(identity.organisationId)
      : env.PAYOUT_SERVICE_ORGANISATION_ID || "1",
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

/** A client that poses as `identity`'s merchant for payout-service's own `/payout` reads. */
export function createPayoutServiceClientForMerchant(
  identity: MerchantIdentity,
  env: NodeJS.ProcessEnv = process.env
): ApiClient {
  return createApiClient(new DirectServiceTransport(payoutServiceSettings(env, identity)));
}

/** Like `withPayoutServiceApi`, but the request poses as `identity`'s merchant. */
export async function withPayoutServiceApiForMerchant<T>(
  identity: MerchantIdentity,
  factory: (client: ApiClient, token: string) => T
): Promise<T> {
  const token = await readSessionToken();
  if (!token) throw new Error("Sign in required");
  return factory(createPayoutServiceClientForMerchant(identity), token);
}
