import "server-only";
import { ZodError, type z } from "zod";
import { parseExactJson, prettyExactJson } from "../exact-json";
import { createApiClient, type ApiClient } from "./client";
import { ApiTransportError } from "./live-transport";
import { logApiOperation } from "./logger";
import { readSessionToken } from "./session-api";
import type { ApiRequest, ApiRouteTemplate, ApiTransport } from "./transport";

/*
 * collection-service, called directly rather than through the portal BFF, and always live: these
 * routes have no mock. The portal only calls its back-office routes (`/config/**` and the
 * read-only `/reports/**`), authenticated with the dashboard key; it never poses as a merchant, so
 * it sends no `X-User-*` identity.
 */

/** The routes this transport serves; everything else goes to the BFF's transport. */
export const COLLECTION_SERVICE_ROUTES: ReadonlySet<ApiRouteTemplate> = new Set([
  "/reports/payment-requests",
  "/reports/payment-requests/:publicId",
  "/reports/received-payments",
  "/reports/received-payments/:publicId",
  "/reports/payment-request-charges",
  "/reports/messages",
  "/reports/webhooks",
  "/reports/webhooks/:id",
  "/webhooks/:id/resend",
  "/reports/suspense-cases",
  "/suspense/receipts/:receiptPublicId/proposals",
  "/suspense/cases/:caseId/approve",
  "/suspense/cases/:caseId/reject",
  "/config/fee-plans",
  "/config/fee-plans/:id",
  "/config/fee-plans/:id/tiers",
  "/config/fee-plans/:id/tiers/:tierId",
  "/config/currencies",
  "/config/currencies/:id",
  "/config/countries",
  "/config/countries/:id",
  "/config/charge-types",
  "/config/charge-types/:id",
  "/config/merchants",
  "/config/merchants/:id",
  "/config/merchants/:id/services",
  "/config/merchants/:id/services/:serviceId",
  "/config/merchants/:id/collection-accounts",
  "/config/merchants/:id/collection-accounts/:linkId",
  "/config/merchants/:id/webhook-endpoints",
  "/config/merchants/:id/webhook-endpoints/:endpointId",
  "/config/merchant-services/:id/charges",
  "/config/collection-accounts",
  "/config/collection-accounts/:id",
  "/config/payment-providers",
]);

/** Money and rate fields in collection-service responses: kept as exact decimal strings. */
/** Exported for the test that checks every exact field in the Collections schemas is listed. */
export const EXACT_KEYS: ReadonlySet<string> = new Set([
  "amount",
  "paymentRequestAmount",
  "approvalThreshold",
  "dailyLimit",
  "baseAmount",
  "totalAmount",
  "customerCharges",
  "customerAmount",
  "totalCharges",
  "netAmount",
  "minAmount",
  "maxAmount",
  "fixedFee",
  "feePercent",
  "minFee",
  "maxFee",
]);

/**
 * A service's address from settings, without a trailing slash. Plain HTTP is accepted, and an
 * address without a scheme (`localhost:8081/api/v1`) is read as HTTP. Empty when unset.
 */
export function serviceBaseUrl(value: string | undefined): string {
  const text = (value ?? "").trim().replace(/\/+$/, "");
  if (!text) return "";
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`;
}

/** Bodies longer than this are cut for the screen; the service's own logs keep the rest. */
const MAX_BODY = 4000;

/** Which backend service a direct transport talks to, and how it authenticates. */
export interface DirectServiceSettings {
  /** The service's name in messages, e.g. "collection-service". */
  label: string;
  /** Its settings' prefix, e.g. "COLLECTION_SERVICE" (for "…_BASE_URL is not set"). */
  envPrefix: string;
  /** Routes authenticated with the dashboard key; everything else gets the identity headers. */
  keyedPrefixes: readonly string[];
  /** The only routes that take writes; every other route is read-only. */
  writablePrefixes: readonly string[];
  /**
   * Dashboard routes (a subset of `keyedPrefixes`) that also carry the acting user in X-User-Id,
   * for a maker-checker flow authenticated by the dashboard key rather than a separate ops token
   * (collection-service's `/suspense/**`). Every other dashboard route ignores `actorId`.
   */
  actorPrefixes?: readonly string[];
  /** Money and rate fields kept as exact decimal strings. */
  exactKeys: ReadonlySet<string>;
  /** Extra members of the X-User-Grants header, e.g. payout-service's `roleGrants: []`. */
  grants?: Record<string, unknown>;
  /**
   * Maker-checker routes: authenticated with a service token and the acting user, with neither the
   * dashboard key nor the gateway's identity headers. They take reads and writes alike.
   */
  ops?: { prefixes: readonly string[]; tokenHeader: string; token: string; tokenEnv: string };
  baseUrl: string;
  timeoutMs: number;
  userId: string;
  roles: string;
  organisationId: string;
  dashboardApiKey: string;
}

export type CollectionServiceSettings = DirectServiceSettings;

/**
 * The signed-in merchant a direct-service call poses as, for a route that takes none of the
 * dashboard key, the ops token, or no identity at all: its own `/balance`, `/payouts`, `/payout`
 * and `/payments/c2b` reads and writes. Resolved from the session, never from a request parameter.
 */
export interface MerchantIdentity {
  userId: number;
  /** Sent as-is in `X-User-Roles`; the backend only requires it be non-empty. */
  roles: string;
  organisationId: number;
}

/** `DirectServiceSettings`'s identity fields, from a resolved merchant or (default) from none. */
export function identitySettings(identity?: MerchantIdentity) {
  return {
    userId: identity ? String(identity.userId) : "",
    roles: identity ? identity.roles : "",
    organisationId: identity ? String(identity.organisationId) : "",
  };
}

export function collectionServiceSettings(
  env: NodeJS.ProcessEnv = process.env,
  identity?: MerchantIdentity
): DirectServiceSettings {
  const timeout = Number(env.COLLECTION_SERVICE_TIMEOUT_MS);
  return {
    baseUrl: serviceBaseUrl(env.COLLECTION_SERVICE_BASE_URL),
    timeoutMs: Number.isInteger(timeout) && timeout > 0 ? timeout : 10_000,
    // Every ops route the portal calls is under /config or /reports (dashboard key), so no
    // identity is sent for those; `/payments/c2b` is the merchant portal's own, and poses as the
    // resolved merchant when `identity` is given.
    ...identitySettings(identity),
    dashboardApiKey: env.COLLECTION_SERVICE_DASHBOARD_API_KEY ?? "",
    label: "collection-service",
    envPrefix: "COLLECTION_SERVICE",
    // Reports read with the dashboard key too; /webhooks/:id/resend and /suspense/** are the
    // writes outside /config (suspense also carries the acting user, see X-User-Id above).
    keyedPrefixes: ["/config/", "/reports/", "/webhooks/", "/suspense/"],
    writablePrefixes: ["/config/", "/webhooks/", "/suspense/"],
    actorPrefixes: ["/suspense/"],
    exactKeys: EXACT_KEYS,
  };
}

/** A client that poses as `identity`'s merchant for collection-service's own `/payments/c2b`. */
export function createCollectionServiceClientForMerchant(
  identity: MerchantIdentity,
  env: NodeJS.ProcessEnv = process.env
): ApiClient {
  return createApiClient(new DirectServiceTransport(collectionServiceSettings(env, identity)));
}

/** Like `withSessionApi`, but bound to collection-service, posing as `identity`'s merchant. */
export async function withCollectionServiceApiForMerchant<T>(
  identity: MerchantIdentity,
  factory: (client: ApiClient, token: string) => T
): Promise<T> {
  const token = await readSessionToken();
  if (!token) throw new Error("Sign in required");
  return factory(createCollectionServiceClientForMerchant(identity), token);
}

function clip(text: string) {
  return text.length > MAX_BODY
    ? `${text.slice(0, MAX_BODY)}\n… (${text.length - MAX_BODY} more characters)`
    : text;
}

/** The service's own words for a refusal: its message, then its error code. */
function refusal(label: string, status: number, body: unknown): string {
  const envelope = (body ?? {}) as { message?: unknown; errorCode?: unknown };
  const message =
    typeof envelope.message === "string" && envelope.message
      ? envelope.message
      : `${label} answered ${status}`;
  return typeof envelope.errorCode === "string" ? `${message} (${envelope.errorCode})` : message;
}

/**
 * A backend service called directly rather than through the BFF: collection-service, and
 * payout-service (lib/api/payout-service.ts). Dashboard routes carry the dashboard key; the rest
 * carry the gateway's identity headers and are read-only.
 */
export class DirectServiceTransport implements ApiTransport {
  constructor(private readonly settings: DirectServiceSettings) {}

  async request<T>(request: ApiRequest<unknown>, schema: z.ZodType<T>): Promise<T> {
    const trace = {
      method: request.method,
      routeTemplate: request.routeTemplate,
      correlationId: request.correlationId,
    };
    const startedAt = performance.now();
    // Route template, status and time only: the query string can carry a phone number.
    const fail = (error: ApiTransportError): never => {
      logApiOperation({
        ...trace,
        status: error.status,
        outcome: error.kind,
        durationMs: performance.now() - startedAt,
      });
      throw error;
    };

    const { baseUrl, timeoutMs, userId, roles, organisationId, dashboardApiKey } = this.settings;
    const { label, envPrefix, keyedPrefixes, writablePrefixes, exactKeys } = this.settings;
    const under = (prefixes: readonly string[]) =>
      prefixes.some((prefix) => request.routeTemplate.startsWith(prefix));
    // Dashboard routes authenticate with the dashboard key; everything else with identity headers.
    const config = under(keyedPrefixes);
    const withActor =
      config && under(this.settings.actorPrefixes ?? []) && request.actorId !== undefined;
    const ops =
      this.settings.ops && under(this.settings.ops.prefixes) ? this.settings.ops : undefined;
    if (!baseUrl) fail(new ApiTransportError("network", `${envPrefix}_BASE_URL is not set`));
    // Only the dashboard's configuration routes take writes: a POST to `/charge` would start a
    // real payment request (and to `/payout`, a real payout), so lookups stay read-only.
    if (request.method !== "GET" && !ops && !under(writablePrefixes))
      fail(new ApiTransportError("network", `Lookups against ${label} are read-only`));
    if (config && !dashboardApiKey)
      fail(new ApiTransportError("network", `${envPrefix}_DASHBOARD_API_KEY is not set`));

    if (ops && !ops.token) fail(new ApiTransportError("network", `${ops.tokenEnv} is not set`));
    if (ops && request.actorId === undefined)
      fail(new ApiTransportError("network", `An acting user is required for ${label} operations`));

    const url = new URL(`${baseUrl}/${request.path.replace(/^\//, "")}`);
    for (const [key, value] of Object.entries(request.query ?? {}))
      if (value !== undefined && value !== "") url.searchParams.set(key, String(value));

    let response: Response;
    try {
      const hasBody = request.method !== "GET" && request.body !== undefined;
      response = await fetch(url, {
        method: request.method,
        // Amounts travel as decimal strings (Jackson reads them into BigDecimal exactly).
        body: hasBody ? JSON.stringify(request.body) : undefined,
        headers: {
          Accept: "application/json",
          ...(hasBody ? { "Content-Type": "application/json" } : {}),
          "x-correlation-id": request.correlationId,
          ...(ops
            ? { [ops.tokenHeader]: ops.token, "X-User-Id": String(request.actorId) }
            : config
              ? {
                  "X-Dashboard-Api-Key": dashboardApiKey,
                  // Suspense's maker-checker routes carry the acting user; the key authenticates
                  // the portal, not a person (collection-service's /suspense/** only).
                  ...(withActor ? { "X-User-Id": String(request.actorId) } : {}),
                }
              : {
                  "X-User-Id": userId,
                  "X-User-Roles": roles,
                  "X-User-Grants": JSON.stringify({
                    organisationId: Number(organisationId),
                    ...this.settings.grants,
                  }),
                }),
        },
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      return fail(
        name === "TimeoutError" || name === "AbortError"
          ? new ApiTransportError(
              "timeout",
              `No answer from ${label} within ${timeoutMs} ms`,
              undefined,
              { cause: error }
            )
          : new ApiTransportError("network", `Could not reach ${label} at ${baseUrl}`, undefined, {
              cause: error,
              body: error instanceof Error ? error.message : undefined,
            })
      );
    }

    const text = await response.text().catch(() => "");
    const shown = text ? clip(prettyExactJson(text)) : undefined;
    let body: unknown;
    try {
      body = text ? parseExactJson(text, exactKeys) : undefined;
    } catch (error) {
      return fail(
        new ApiTransportError(
          response.ok ? "invalid-response" : "http",
          response.ok
            ? `${label} did not answer with JSON`
            : `${label} answered ${response.status}`,
          response.status,
          { cause: error, body: shown }
        )
      );
    }
    if (!response.ok)
      return fail(
        new ApiTransportError("http", refusal(label, response.status, body), response.status, {
          body: shown,
        })
      );

    try {
      const parsed = schema.parse(body);
      logApiOperation({
        ...trace,
        status: response.status,
        outcome: "success",
        durationMs: performance.now() - startedAt,
      });
      return parsed;
    } catch (error) {
      if (!(error instanceof ZodError)) throw error;
      const where = error.issues[0]?.path.join(".") || "the body";
      return fail(
        new ApiTransportError(
          "invalid-response",
          `The response doesn't match the documented shape (at ${where}: ${error.issues[0]?.message ?? "invalid"})`,
          response.status,
          { cause: error, body: shown }
        )
      );
    }
  }
}

/** collection-service's transport (the name the portal client and tests use). */
export const CollectionServiceTransport = DirectServiceTransport;

/** Sends collection-service's routes to it and everything else to the portal's own transport. */
export class RoutedTransport implements ApiTransport {
  constructor(
    private readonly portal: ApiTransport,
    private readonly collectionService: ApiTransport
  ) {}

  request<T>(request: ApiRequest<unknown>, schema: z.ZodType<T>): Promise<T> {
    return COLLECTION_SERVICE_ROUTES.has(request.routeTemplate)
      ? this.collectionService.request(request, schema)
      : this.portal.request(request, schema);
  }
}
