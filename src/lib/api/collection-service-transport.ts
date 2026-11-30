import "server-only";
import { ZodError, type z } from "zod";
import { parseExactJson, prettyExactJson } from "../exact-json";
import { ApiTransportError } from "./live-transport";
import { logApiOperation } from "./logger";
import type { ApiRequest, ApiRouteTemplate, ApiTransport } from "./transport";

/*
 * collection-service, called directly rather than through the portal BFF, and always live: these
 * routes have no mock. The service sits behind a gateway that injects trusted `X-User-*` headers
 * (HeaderAuthFilter); until the BFF fronts it, the portal sends them from settings here. That is
 * the one place real auth replaces later.
 */

/** The routes this transport serves, whatever PORTAL_API_MODE says for the rest. */
export const COLLECTION_SERVICE_ROUTES: ReadonlySet<ApiRouteTemplate> = new Set([
  "/charge",
  "/charge/:publicId",
  "/payments/c2b",
  "/payments/c2b/:publicId",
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
const EXACT_KEYS = new Set([
  "amount",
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

/** Bodies longer than this are cut for the screen; the service's own logs keep the rest. */
const MAX_BODY = 4000;

export interface CollectionServiceSettings {
  /** e.g. `http://localhost:8080/api/v1`, the service's context path included. */
  baseUrl: string;
  timeoutMs: number;
  userId: string;
  roles: string;
  /** Which organisation's merchant the service reports on: it scopes every lookup to one. */
  organisationId: string;
  /** `X-Dashboard-Api-Key` for the `/config/**` routes (fee plans, currencies). */
  dashboardApiKey: string;
}

export function collectionServiceSettings(
  env: NodeJS.ProcessEnv = process.env
): CollectionServiceSettings {
  const timeout = Number(env.COLLECTION_SERVICE_TIMEOUT_MS);
  return {
    baseUrl: (env.COLLECTION_SERVICE_BASE_URL ?? "").trim().replace(/\/+$/, ""),
    timeoutMs: Number.isInteger(timeout) && timeout > 0 ? timeout : 10_000,
    userId: env.COLLECTION_SERVICE_USER_ID || "1",
    roles: env.COLLECTION_SERVICE_ROLES || "ROLE_MERCHANT",
    organisationId: env.COLLECTION_SERVICE_ORGANISATION_ID || "1",
    dashboardApiKey: env.COLLECTION_SERVICE_DASHBOARD_API_KEY ?? "",
  };
}

function clip(text: string) {
  return text.length > MAX_BODY
    ? `${text.slice(0, MAX_BODY)}\n… (${text.length - MAX_BODY} more characters)`
    : text;
}

/** The service's own words for a refusal: its message, then its error code. */
function refusal(status: number, body: unknown): string {
  const envelope = (body ?? {}) as { message?: unknown; errorCode?: unknown };
  const message =
    typeof envelope.message === "string" && envelope.message
      ? envelope.message
      : `collection-service answered ${status}`;
  return typeof envelope.errorCode === "string" ? `${message} (${envelope.errorCode})` : message;
}

export class CollectionServiceTransport implements ApiTransport {
  constructor(private readonly settings: CollectionServiceSettings) {}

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
    // `/config/**` authenticates with the dashboard key; everything else with the identity headers.
    const config = request.routeTemplate.startsWith("/config/");
    if (!/^https?:\/\//.test(baseUrl))
      fail(
        new ApiTransportError(
          "network",
          "COLLECTION_SERVICE_BASE_URL is not set to an HTTP(S) address"
        )
      );
    // Only the dashboard's `/config/**` routes take writes: a POST to `/charge` would start a real
    // payment request, so the lookup routes stay read-only whatever a caller asks.
    if (request.method !== "GET" && !config)
      fail(new ApiTransportError("network", "Lookups against collection-service are read-only"));
    if (config && !dashboardApiKey)
      fail(new ApiTransportError("network", "COLLECTION_SERVICE_DASHBOARD_API_KEY is not set"));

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
          ...(config
            ? { "X-Dashboard-Api-Key": dashboardApiKey }
            : {
                "X-User-Id": userId,
                "X-User-Roles": roles,
                "X-User-Grants": JSON.stringify({ organisationId: Number(organisationId) }),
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
              `No answer from collection-service within ${timeoutMs} ms`,
              undefined,
              { cause: error }
            )
          : new ApiTransportError(
              "network",
              `Could not reach collection-service at ${baseUrl}`,
              undefined,
              { cause: error, body: error instanceof Error ? error.message : undefined }
            )
      );
    }

    const text = await response.text().catch(() => "");
    const shown = text ? clip(prettyExactJson(text)) : undefined;
    let body: unknown;
    try {
      body = text ? parseExactJson(text, EXACT_KEYS) : undefined;
    } catch (error) {
      return fail(
        new ApiTransportError(
          response.ok ? "invalid-response" : "http",
          response.ok
            ? "collection-service did not answer with JSON"
            : `collection-service answered ${response.status}`,
          response.status,
          { cause: error, body: shown }
        )
      );
    }
    if (!response.ok)
      return fail(
        new ApiTransportError("http", refusal(response.status, body), response.status, {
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
