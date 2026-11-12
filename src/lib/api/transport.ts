import type { z } from "zod";

export const API_ROUTE_TEMPLATES = [
  "/auth/login",
  "/auth/otp/verify",
  "/auth/otp/resend",
  "/auth/refresh",
  "/auth/password-reset/request",
  "/auth/password-reset/verify",
  "/auth/password-reset/confirm",
  "/auth/logout",
  "/auth/me",
  // PSP BFF (docs/psp-api-contract.md): staff and roles, audit, search.
  "/staff",
  "/staff/:id",
  "/staff/:id/status",
  "/staff/:id/roles",
  "/staff/:id/roles/:roleCode",
  "/staff/:id/channel-access",
  "/roles",
  "/audit-logs/:id",
  "/search",
  // Onboarding (contract → Onboarding — /merchants).
  "/merchants",
  "/merchants/options",
  "/merchants/board",
  "/merchants/:id",
  "/merchants/:id/addresses",
  "/merchants/:id/people",
  "/merchants/:id/people/:linkId",
  "/merchants/:id/documents",
  "/merchants/:id/documents/:docId/file",
  "/merchants/:id/documents/:docId/review",
  "/merchants/:id/checks",
  "/merchants/:id/kyb",
  "/merchants/:id/features",
  "/dashboard",
  "/field-submissions",
  "/field-submissions/:id",
  "/pillars/:pillar",
  "/pillars/:pillar/summary",
  "/pillars/:pillar/form-options",
  "/participants",
  "/participants/:id",
  "/referrals",
  "/referrals/:id",
  "/grants",
  "/grants/:id",
  "/projects",
  "/projects/:id",
  "/donors",
  "/donors/:id",
  "/assessments",
  "/assessments/:id",
  "/reports",
  "/reports/:id",
  "/audit-logs",
  "/admin/users",
  "/admin/users/:id",
  "/admin/roles",
  "/admin/roles/:id",
  "/admin/permissions",
  "/admin/permissions/:id",
  "/admin/permission-grants",
  "/admin/permission-grants/:id",
  "/admin/permission-grants/:id/restore",
  "/admin/role-assignments",
  "/admin/role-assignments/:id",
  "/admin/role-assignments/:id/restore",
  "/admin/pipelines",
  "/admin/pipelines/pillars",
  "/admin/pipelines/:id",
  "/admin/pipelines/:id/stages",
  "/admin/providers",
  "/admin/providers/:id",
  "/admin/professionals",
  "/admin/professionals/:id",
  // Master data (lookups): one resource per table. `/pillars/:id` is the pillar row itself,
  // distinct from the pillar-scoped `/pillars/:pillar/...` routes.
  "/pillars",
  "/pillars/:id",
  "/pillars/:id/restore",
  "/counties",
  "/counties/:id",
  "/counties/:id/restore",
  "/sub-counties",
  "/sub-counties/:id",
  "/sub-counties/:id/restore",
  "/wards",
  "/wards/:id",
  "/wards/:id/restore",
  "/partner-institutions",
  "/partner-institutions/:id",
  "/partner-institutions/:id/restore",
  "/activity-types",
  "/activity-types/:id",
  "/activity-types/:id/restore",
  "/activity-topics",
  "/activity-topics/:id",
  "/activity-topics/:id/restore",
  "/donors/:id/restore",
  "/lookups",
  "/lookups/:table",
  "/lookups/:table/:id",
] as const;

export type ApiRouteTemplate = (typeof API_ROUTE_TEMPLATES)[number];

export interface ApiRequest<TBody = undefined> {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  routeTemplate: ApiRouteTemplate;
  query?: Record<string, string | number | boolean | undefined>;
  body?: TBody;
  token?: string;
  correlationId: string;
  /**
   * The submission's `Idempotency-Key` (contract → Idempotency). Writes always carry one: the
   * form's key when it passes one, so a retried submission has one effect, else one per request.
   */
  idempotencyKey?: string;
}

export interface ApiTransport {
  request<T>(request: ApiRequest<unknown>, schema: z.ZodType<T>): Promise<T>;
}
