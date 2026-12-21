import "server-only";
import { ZodError, type z } from "zod";
import { parseExactJson, prettyExactJson } from "../exact-json";
import { ApiTransportError } from "./live-transport";
import { logApiOperation } from "./logger";
import type { ApiRequest, ApiRouteTemplate, ApiTransport } from "./transport";

/*
 * collection-service, called directly rather than through the portal BFF, and always live: these
 * routes have no mock. The portal only calls its back-office routes (`/config/**` and the
 * read-only `/reports/**`), authenticated with the dashboard key; it never poses as a merchant, so
 * it sends no `X-User-*` identity.
 */

/** The routes this transport serves, whatever PORTAL_API_MODE says for the rest. */
export const COLLECTION_SERVICE_ROUTES: ReadonlySet<ApiRouteTemplate> = new Set([
  "/reports/payment-requests",
  "/reports/payment-requests/:publicId",
  "/reports/received-payments",
  "/reports/received-payments/:publicId",
  "/reports/payment-request-charges",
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
  /** Money and rate fields kept as exact decimal strings. */
  exactKeys: ReadonlySet<string>;
  /** Extra members of the X-User-Grants header, e.g. payout-service's `roleGrants: []`. */
  grants?: Record<string, unknown>;
  /**
   * Maker-checker routes: authenticated with a service token and the acting user, with neither the
   * dashboard key nor the gateway's identity headers. They take reads and writes alike.
   */
  ops?: { prefixes: readonly string[]; tokenHeader: string; token: string; tokenEnv: string };
  /**
   * Routes the service authenticates from Identity's signed grants for its own audience (finance
   * wallets): the signed-in user's session token is exchanged at Identity for a short-lived signed
   * token, and that, with the user and roles Identity names, is all the request carries. They take
   * reads and writes alike.
   */
  signed?: {
    prefixes: readonly string[];
    /** Identity's audience for this service, e.g. `psp.finance`. */
    audience: string;
    /** Identity's base URL including `/api/v1`; empty when identity mode is off. */
    identityBaseUrl: string;
    identityTimeoutMs: number;
  };
  baseUrl: string;
  timeoutMs: number;
  userId: string;
  roles: string;
  organisationId: string;
  dashboardApiKey: string;
}

export type CollectionServiceSettings = DirectServiceSettings;

export function collectionServiceSettings(
  env: NodeJS.ProcessEnv = process.env
): DirectServiceSettings {
  const timeout = Number(env.COLLECTION_SERVICE_TIMEOUT_MS);
  return {
    baseUrl: serviceBaseUrl(env.COLLECTION_SERVICE_BASE_URL),
    timeoutMs: Number.isInteger(timeout) && timeout > 0 ? timeout : 10_000,
    // Every collection-service route the portal calls is under /config or /reports (dashboard
    // key), so no identity is ever sent: no organisation is configured or assumed.
    userId: "",
    roles: "",
    organisationId: "",
    dashboardApiKey: env.COLLECTION_SERVICE_DASHBOARD_API_KEY ?? "",
    label: "collection-service",
    envPrefix: "COLLECTION_SERVICE",
    // Reports read with the dashboard key too, but only /config takes writes.
    keyedPrefixes: ["/config/", "/reports/"],
    writablePrefixes: ["/config/"],
    exactKeys: EXACT_KEYS,
  };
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

/** What Identity vouches for about a user, for one audience: forwarded as the service's identity headers. */
export interface SignedIdentity {
  userId: string;
  roles: string;
  signedGrants: string;
}

/** A signed token lives 60 s at Identity; reads reuse one for this long, writes always take a fresh one. */
const SIGNED_READ_REUSE_MS = 20_000;
const SIGNED_CACHE_LIMIT = 200;
const signedReads = new Map<string, { identity: SignedIdentity; expires: number }>();

/**
 * Exchanges the user's session token for Identity's signed grants (`POST /identity/auth/validate`).
 * Identity refusing the session is a 401 the screen can show; anything else (Identity down, no
 * signing key) is a failure to reach it, never a service answer.
 */
async function signedIdentity(
  signed: NonNullable<DirectServiceSettings["signed"]>,
  token: string,
  correlationId: string,
  fresh: boolean
): Promise<SignedIdentity> {
  const key = `${signed.audience}|${token}`;
  const now = Date.now();
  const kept = signedReads.get(key);
  if (!fresh && kept && kept.expires > now) return kept.identity;

  const url = new URL(`${signed.identityBaseUrl}/identity/auth/validate`);
  url.searchParams.set("audience", signed.audience);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        "x-correlation-id": correlationId,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(signed.identityTimeoutMs),
    });
  } catch (error) {
    throw new ApiTransportError(
      "network",
      "Could not reach the identity service to sign you in to Finance",
      undefined,
      {
        cause: error,
      }
    );
  }
  if (response.status === 401 || response.status === 403)
    throw new ApiTransportError("http", "Your sign-in was refused. Sign in again.", 401);
  const userId = response.headers.get("X-User-Id");
  const grants = response.headers.get("X-User-Grants-Signed");
  if (!response.ok || !userId || !grants)
    throw new ApiTransportError(
      "network",
      `The identity service could not sign your Finance access (${response.status})`,
      response.status
    );
  const identity = {
    userId,
    roles: response.headers.get("X-User-Roles") ?? "",
    signedGrants: grants,
  };
  if (signedReads.size >= SIGNED_CACHE_LIMIT) signedReads.clear();
  signedReads.set(key, { identity, expires: now + SIGNED_READ_REUSE_MS });
  return identity;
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
    const ops =
      this.settings.ops && under(this.settings.ops.prefixes) ? this.settings.ops : undefined;
    if (!baseUrl) fail(new ApiTransportError("network", `${envPrefix}_BASE_URL is not set`));
    // Only the dashboard's configuration routes take writes: a POST to `/charge` would start a
    // real payment request (and to `/payout`, a real payout), so lookups stay read-only.
    const signed =
      this.settings.signed && under(this.settings.signed.prefixes)
        ? this.settings.signed
        : undefined;
    if (request.method !== "GET" && !ops && !signed && !under(writablePrefixes))
      fail(new ApiTransportError("network", `Lookups against ${label} are read-only`));
    if (config && !dashboardApiKey)
      fail(new ApiTransportError("network", `${envPrefix}_DASHBOARD_API_KEY is not set`));

    if (ops && !ops.token) fail(new ApiTransportError("network", `${ops.tokenEnv} is not set`));
    if (ops && request.actorId === undefined)
      fail(new ApiTransportError("network", `An acting user is required for ${label} operations`));
    if (signed && !signed.identityBaseUrl)
      fail(new ApiTransportError("network", "IDENTITY_API_BASE_URL is not set"));
    if (signed && !request.token)
      fail(new ApiTransportError("network", `A signed-in user is required for ${label} wallets`));
    let identity: SignedIdentity | undefined;
    if (signed) {
      try {
        identity = await signedIdentity(
          signed,
          request.token!,
          request.correlationId,
          request.method !== "GET"
        );
      } catch (error) {
        return fail(
          error instanceof ApiTransportError
            ? error
            : new ApiTransportError("network", String(error))
        );
      }
    }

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
          ...(identity
            ? {
                "X-User-Id": identity.userId,
                "X-User-Roles": identity.roles,
                "X-User-Grants-Signed": identity.signedGrants,
              }
            : ops
              ? { [ops.tokenHeader]: ops.token, "X-User-Id": String(request.actorId) }
              : config
                ? { "X-Dashboard-Api-Key": dashboardApiKey }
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
