import "server-only";
import { API_ROUTE_TEMPLATES, type ApiRequest } from "../api/transport";
import { getEffectiveGrants } from "../auth/permissions";
import { type MockContext, type ResourceContext } from "./context";
import { envelope } from "./core";
import { masterDataAlias } from "./master-data-aliases";
import { resolvePermission } from "./resources/permission";
import { readResource } from "./resources/read";
import { resolveTarget } from "./resources/target";
import { writeResource } from "./resources/write";
import { handleAdminCommands } from "./routes/admin";
import { handleAuditLogs } from "./routes/audit-logs";
import { handleCurrentUser, handleSessionRoutes, SESSION_EXPIRED } from "./routes/auth";
import { handleDashboard } from "./routes/dashboard";
import { handleFacilitatorOptions } from "./routes/facilitators";
import { handleGrantRecommendations } from "./routes/grant-recommendations";
import { handleReportViews } from "./routes/reports";
import {
  handleDashboardOverview,
  handleFormOptions,
  handleLookupBatch,
  handlePillarSummary,
} from "./routes/views";
import { getMockStore, resolveMockToken } from "./store";
import { type ApiEnvelope } from "@/types/api";

/**
 * In-process stand-in for the portal backend. Dispatches a request to the
 * route modules in order; each returns an envelope when it owns the route or
 * `undefined` to pass. Everything else falls through to the generic resource
 * flow: resolve the target, choose the permission, then read or write.
 */
export async function handleMockRequest(
  request: ApiRequest<unknown>
): Promise<ApiEnvelope<unknown>> {
  const store = getMockStore();
  const url = new URL(request.path, "http://mock.invalid");
  if (!request.path.startsWith("/") || url.origin !== "http://mock.invalid") return envelope(404);
  for (const [key, value] of Object.entries(request.query ?? {}))
    if (value !== undefined) url.searchParams.set(key, String(value));
  const query = url.searchParams;
  const parts = url.pathname.split("/").filter(Boolean);
  // Some paths fit two templates (`/pillars/3` is both the pillar row and a pillar-scoped
  // route), so the request's own template decides, as long as it fits the path.
  const fits = (route: string) =>
    new RegExp("^" + route.replace(/:[^/]+/g, "[^/]+") + "$").test(url.pathname);
  if (!API_ROUTE_TEMPLATES.includes(request.routeTemplate) || !fits(request.routeTemplate))
    return envelope(404);
  const alias = masterDataAlias(request, url.pathname);
  if (alias && "resultCode" in alias) return alias;
  if (alias) {
    const response = await handleMockRequest(alias.request);
    return alias.reply ? alias.reply(response) : response;
  }
  // Login and logout run before the caller is known, so they get no user or grants.
  const session = { request, store, url, query, parts, userId: 0, grants: [] };
  const sessionResponse = handleSessionRoutes(session);
  if (sessionResponse) return sessionResponse;
  // A missing, expired or revoked token is 401, so the portal refreshes; 403 means no access.
  const userId = resolveMockToken(request.token);
  if (userId === undefined) return envelope(401, null, SESSION_EXPIRED);
  const grants = getEffectiveGrants(userId);
  if (!grants.length) return envelope(403);
  let ctx: MockContext = { ...session, userId, grants };
  const routed =
    handleCurrentUser(ctx) ??
    handleAuditLogs(ctx) ??
    handleAdminCommands(ctx) ??
    handleReportViews(ctx) ??
    handleFacilitatorOptions(ctx) ??
    handleGrantRecommendations(ctx) ??
    handleLookupBatch(ctx) ??
    handlePillarSummary(ctx) ??
    handleFormOptions(ctx) ??
    handleDashboardOverview(ctx) ??
    handleDashboard(ctx);
  if (routed) return routed;

  const linked = linkResourceRequest(ctx);
  if ("resultCode" in linked) return linked;
  ctx = linked;
  const target = resolveTarget(ctx);
  if ("resultCode" in target) return target;
  const permission = resolvePermission({ ...ctx, ...target });
  if (typeof permission !== "string") return permission;
  const resource: ResourceContext = { ...ctx, ...target, permission };
  return request.method === "GET" ? readResource(resource) : writeResource(resource);
}

/** The link resources: a role's permission grants and users' role assignments. */
const LINK_RESOURCES = ["permission-grants", "role-assignments"];
/** Role-assignment list filters the API names in camelCase, and the columns they filter. */
const ASSIGNMENT_FILTERS: Record<string, string> = { userId: "user_id", roleId: "role_id" };

/**
 * Shapes link-resource requests for the generic resource flow, as the backend serves them:
 * grants are read through the matrix (there is no list), assignment filters are camelCase,
 * and `POST …/:id/restore` un-deletes a link (served as a PATCH of `is_deleted`).
 */
function linkResourceRequest(ctx: MockContext): MockContext | ApiEnvelope<unknown> {
  const { request, query, parts } = ctx;
  if (parts[0] !== "admin" || !LINK_RESOURCES.includes(parts[1])) return ctx;
  if (query.has("table")) return envelope(422);
  if (parts[3] === "restore") {
    if (request.method !== "POST" || parts.length !== 4 || request.body !== undefined)
      return envelope(422);
    return {
      ...ctx,
      parts: parts.slice(0, 3),
      request: { ...request, method: "PATCH", body: { is_deleted: false } },
      restoring: true,
    };
  }
  if (request.method !== "GET") return ctx;
  if (parts[1] === "permission-grants") return envelope(422, null, "Read grants from the matrix");
  for (const [name, column] of Object.entries(ASSIGNMENT_FILTERS)) {
    const value = query.get(name);
    if (value === null) continue;
    query.delete(name);
    query.set(column, value);
  }
  return ctx;
}
