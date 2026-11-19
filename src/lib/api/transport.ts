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
  "/roles/:id",
  "/roles/permissions",
  "/permissions",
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
  // Onboarding setup and access (contract → Onboarding setup and access, ONB-07 to ONB-10).
  "/merchants/:id/collection",
  "/merchants/:id/collection/services",
  "/merchants/:id/collection/services/:serviceId",
  "/merchants/:id/collection/services/:serviceId/fee-plans",
  "/merchants/:id/collection/services/:serviceId/fee-plans/:assignmentId",
  "/merchants/:id/collection/paybills",
  "/merchants/:id/collection/paybills/:linkId",
  "/merchants/:id/payout",
  "/merchants/:id/payout/fee-plans",
  "/merchants/:id/payout/fee-plans/:assignmentId",
  "/merchants/:id/payout/settlement-accounts",
  "/merchants/:id/payout/settlement-accounts/:beneficiaryId/name-enquiry",
  "/merchants/:id/payout/settlement-accounts/:beneficiaryId/designate",
  "/merchants/:id/payout/enabled",
  "/merchants/:id/payout/auto-approval",
  "/merchants/:id/users",
  "/merchants/:id/users/:userId",
  "/merchants/:id/users/:userId/status",
  "/merchants/:id/users/:userId/unlock",
  "/merchants/:id/users/:userId/password-change",
  "/merchants/:id/api-clients",
  "/merchants/:id/api-clients/:clientId",
  "/merchants/:id/api-clients/:clientId/rotate",
  "/merchants/:id/api-clients/:clientId/status",
  // Payouts (contract → Payouts, PAY-01).
  "/payouts/options",
  "/payouts",
  "/payouts/:publicId",
  // Payout approval queue (contract → Payout approval queue, PAY-03).
  "/payouts/approvals",
  "/payouts/approvals/:subjectType/:publicId",
  // Payouts needing attention (contract → Payouts needing attention, PAY-04).
  "/payouts/attention",
  "/payouts/:publicId/status-query",
  "/payouts/:publicId/retry",
  // Screening review (contract → Screening review, PAY-05).
  "/payouts/screening",
  "/payouts/screening/:id/review",
  // Bulk payout files (contract → Bulk payout files, PAY-02).
  "/payouts/batches",
  "/payouts/batches/:publicId",
  "/payouts/batches/:publicId/cancel",
  // Beneficiaries (contract → Beneficiaries, PAY-06).
  "/payouts/beneficiaries",
  "/payouts/beneficiaries/:publicId",
  "/payouts/beneficiaries/:publicId/name-enquiry",
  "/payouts/beneficiaries/:publicId/status",
  // Float (contract → Float, PAY-07).
  "/payouts/funding-accounts",
  "/payouts/funding-accounts/:id/balances",
  "/payouts/funding-accounts/:id/balance-query",
  "/payouts/funding-accounts/:id/threshold",
  // Routes, funding accounts and banks (contract → Routes, funding accounts and banks, PAY-08).
  "/payouts/routes",
  "/payouts/routes/options",
  "/payouts/routes/preview",
  "/payouts/routes/:id",
  "/payouts/funding-accounts/:id/status",
  "/payouts/providers/:id/status",
  // Payout fee plans (contract → Payout fee plans, PAY-09).
  "/payouts/fee-plans",
  "/payouts/fee-plans/:id",
  "/payouts/fee-plans/:id/status",
  "/payouts/fee-plans/:id/preview",
  // Payout webhooks (contract → Payout webhooks, PAY-10).
  "/payouts/webhooks",
  "/payouts/webhooks/:id",
  "/payouts/webhooks/:id/resend",
  "/payouts/merchants/:merchantId/webhooks/dead",
  "/payouts/merchants/:merchantId/webhooks/resend-dead",
  // Ledger (contract → Ledger, FIN-01, FIN-02, FIN-03, FIN-05).
  "/ledger/health",
  "/ledger/controls",
  "/ledger/accounts",
  "/ledger/accounts/:id/statement",
  "/ledger/entries/:id",
  "/ledger/merchant-balances",
  "/ledger/merchant-balances/:merchantId/:currency/status",
  "/ledger/holds",
  // Adjustments and reversals (contract → Adjustments and reversals, FIN-06).
  "/ledger/adjustments",
  "/ledger/adjustments/:id",
  "/ledger/adjustments/:id/decision",
  "/ledger/entries",
  "/ledger/entries/:id/reversal",
<<<<<<< HEAD
  // Float funding and sweeps (contract → Float funding and sweeps, FIN-07).
  "/ledger/float",
  "/ledger/float/fundings",
  "/ledger/float/sweeps",
  "/ledger/float/sweeps/:id/completion",
=======
>>>>>>> feature/04-finance-adjustments
  // Reconciliation (contract → Reconciliation, FIN-04).
  "/ledger/reconciliation",
  "/ledger/reconciliation/:check",
  // Revenue and costs (contract → Revenue and costs, FIN-08).
  "/ledger/revenue",
  // Finance dashboard (contract → Finance dashboard, FIN-09).
  "/ledger/dashboard",
  // Payouts dashboard (contract → Payouts dashboard, PAY-11).
  "/payouts/dashboard",
  // STK pushes (contract → STK pushes).
  "/collections/pushes",
  // Collections (contract → Collections — /collections, COL-01 and COL-02).
  "/collections/options",
  "/collections/requests",
  "/collections/requests/:publicId",
  "/collections/payments",
  "/collections/payments/:publicId",
  "/collections/paybills/:id/references/:code",
  // Paybill messages (contract → Paybill messages, COL-03).
  "/collections/messages",
  "/collections/messages/:id",
  // Providers and paybills (contract → Providers and paybills, COL-06).
  "/collections/providers",
  "/collections/providers/:id/status",
  "/collections/paybills/:id/status",
  // Collection fee plans (contract → Collection fee plans, COL-07).
  "/collections/fee-plans",
  "/collections/fee-plans/:id",
  "/collections/fee-plans/:id/status",
  "/collections/fee-plans/:id/preview",
  // Collections dashboard (contract → Collections dashboard, COL-08).
  "/collections/dashboard",
  // Suspense queue (contract → Suspense queue, COL-04).
  "/collections/suspense-cases",
  "/collections/suspense-cases/:id",
  "/collections/suspense-cases/:id/allocation-options",
  "/collections/suspense-cases/:id/take",
  "/collections/suspense-cases/:id/allocate",
  "/collections/suspense-cases/:id/refund",
  "/collections/suspense-cases/:id/write-off",
  // Merchant webhooks (contract → Merchant webhooks, COL-05).
  "/collections/webhooks",
  "/collections/webhooks/:id",
  "/collections/webhooks/:id/resend",
  "/collections/merchants/:merchantId/webhooks/dead",
  "/collections/merchants/:merchantId/webhooks/resend-dead",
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
