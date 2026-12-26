import "server-only";
import { z } from "zod";
import { identityOwns } from "./identity-routes";
import { LiveApiTransport } from "./live-transport";
import type { ApiRequest, ApiTransport } from "./transport";

const toCamel = (key: string) =>
  key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
const toSnake = (key: string) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/**
 * Field names start lowercase (camelCase from identity, snake_case from the portal); a key like
 * `ACTIVE` or `KYB_IN_REVIEW` is data, not a field, and keeps its spelling both ways.
 */
const isFieldName = (key: string) => /^[a-z][a-zA-Z0-9_]*$/.test(key);

/**
 * Fields whose value is data keyed by data: status totals (`ACTIVE`, `last7Days`) and an audit
 * row's stored values. Their own name is converted; their contents are left exactly as sent.
 */
const VERBATIM_FIELDS = new Set(["totals", "oldValues", "newValues"]);

function mapKeys(value: unknown, map: (key: string) => string): unknown {
  if (Array.isArray(value)) return value.map((item) => mapKeys(item, map));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      isFieldName(key) ? map(key) : key,
      VERBATIM_FIELDS.has(key) ? item : mapKeys(item, map),
    ])
  );
}

/** Paging and grant keys the portal's schemas already read in camelCase. */
const KEPT_KEYS = new Set([
  "pageSize",
  "totalItems",
  "totalPages",
  "permissionCode",
  "organisationId",
]);

/** Identity's camelCase envelope as the snake_case the portal's schemas read. */
export function dashboardReply(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  const reply = value as Record<string, unknown>;
  const data = mapKeys(reply.data, (key) => (KEPT_KEYS.has(key) ? key : toSnake(key)));
  const errors = Array.isArray(reply.errors)
    ? reply.errors.map((error) =>
        error && typeof error === "object" && "field" in error
          ? { ...error, field: toSnake(String(error.field)) }
          : error
      )
    : reply.errors;
  return { ...reply, data, errors };
}

/**
 * Writes identity takes without a version: their request bodies have no `updatedAt`, and identity
 * refuses a field it doesn't know (422 UNKNOWN_FIELD). The portal sends `updated_at` on every edit
 * (spec rule 13) for the BFF; for these routes it is left out until identity checks it.
 */
const UNVERSIONED_WRITES = new Set<string>([
  "/merchants/:id",
  "/merchants/:id/documents/:docId/review",
  "/merchants/:id/kyb",
  "/merchants/:id/api-clients/:clientId",
  "/merchants/:id/api-clients/:clientId/rotate",
  "/merchants/:id/api-clients/:clientId/status",
]);

/** The body identity accepts for this route. */
function identityBody(routeTemplate: string, method: string, body: unknown): unknown {
  if (method === "GET" || !UNVERSIONED_WRITES.has(routeTemplate)) return body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  return Object.fromEntries(
    Object.entries(body).filter(([key]) => key !== "updated_at" && key !== "updatedAt")
  );
}

/** Identity's own paths: its auth and reference routes sit under `/identity`. */
const identityPath = (path: string) =>
  path.startsWith("/auth/") || path.startsWith("/reference/") ? `/identity${path}` : path;

/**
 * Sends identity-owned routes to identity-service from the Next.js server. The live transport
 * does the HTTP work (idempotency key, timeout, status handling, logging); this maps paths and
 * key case. Logout's `allDevices` is a query parameter in identity, not a body field.
 */
export class IdentityTransport implements ApiTransport {
  private readonly live: LiveApiTransport;

  constructor(baseUrl: string, timeoutMs = 10000) {
    this.live = new LiveApiTransport(baseUrl, timeoutMs);
  }

  static owns(route: string) {
    return identityOwns(route);
  }

  request<T>(request: ApiRequest<unknown>, schema: z.ZodType<T>): Promise<T> {
    if (!identityOwns(request.routeTemplate))
      throw new Error(`Identity does not serve ${request.routeTemplate}`);
    let body = identityBody(request.routeTemplate, request.method, request.body);
    const query = { ...request.query };
    if (request.routeTemplate === "/auth/logout" && body && typeof body === "object") {
      const { allDevices, ...rest } = body as Record<string, unknown>;
      if (allDevices !== undefined) query.allDevices = String(allDevices);
      body = rest;
    }
    return this.live.request(
      {
        ...request,
        path: identityPath(request.path),
        query,
        body: body === undefined ? undefined : mapKeys(body, toCamel),
      },
      z.unknown().transform(dashboardReply).pipe(schema)
    );
  }
}

/** Identity-owned routes go to identity; every other route keeps its configured transport. */
export class IdentityRoutedTransport implements ApiTransport {
  constructor(
    private readonly identity: ApiTransport,
    private readonly fallback: ApiTransport
  ) {}
  request<T>(request: ApiRequest<unknown>, schema: z.ZodType<T>): Promise<T> {
    return identityOwns(request.routeTemplate)
      ? this.identity.request(request, schema)
      : this.fallback.request(request, schema);
  }
}

/** The identity transport for this deployment's settings, or a clear configuration error. */
export function identityTransport(env: NodeJS.ProcessEnv = process.env): IdentityTransport {
  const baseUrl = env.IDENTITY_API_BASE_URL ?? "";
  if (!/^https?:\/\//.test(baseUrl))
    throw new Error("IDENTITY_API_BASE_URL must be an HTTP(S) URL including /api/v1");
  const timeout = Number(env.IDENTITY_API_TIMEOUT_MS ?? 10000);
  if (!Number.isInteger(timeout) || timeout <= 0)
    throw new Error("Invalid IDENTITY_API_TIMEOUT_MS");
  return new IdentityTransport(baseUrl, timeout);
}
