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
  "/auth/change-password",
  // PSP BFF (docs/psp-api-contract.md): staff and roles, audit.
  "/users",
  "/users/:id",
  "/users/:id/status",
  "/users/:id/roles",
  "/users/:id/roles/:roleCode",
  "/users/:id/channel-access",
  "/users/:id/reset-credentials",
  "/roles",
  "/roles/:id",
  "/roles/permissions",
  "/roles/:code",
  "/roles/:code/permissions",
  "/roles/:code/permissions/:permissionCode",
  // identity-service reference delivery (stride-identity-service ReferenceDeliveryController).
  "/reference/currencies/:code/deliver",
  "/reference/countries/:code/deliver",
  "/permissions",
  "/audit-logs",
  "/audit-logs/options",
  "/audit-logs/:id",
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
  "/merchants/:id/resync",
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
  "/merchants/:id/users/:userId/resend-credentials",
  "/merchants/:id/users/:userId/portal-access",
  "/merchants/:id/api-clients",
  "/merchants/:id/api-clients/:clientId",
  "/merchants/:id/api-clients/:clientId/rotate",
  "/merchants/:id/api-clients/:clientId/status",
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
  // Suspense queue (contract → Suspense queue, COL-04).
  "/collections/suspense-cases",
  "/collections/suspense-cases/:id",
  "/collections/suspense-cases/:id/allocation-options",
  "/collections/suspense-cases/:id/take",
  "/collections/suspense-cases/:id/allocate",
  "/collections/suspense-cases/:id/reverse",
  "/collections/suspense-cases/:id/write-off",
  // Merchant webhooks (contract → Merchant webhooks, COL-05).
  "/collections/webhooks",
  "/collections/webhooks/:id",
  "/collections/webhooks/:id/resend",
  "/collections/merchants/:merchantId/webhooks/dead",
  "/collections/merchants/:merchantId/webhooks/resend-dead",
  // collection-service, called directly and always live (lib/api/collection-service-transport.ts).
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
  "/config/provider-tariffs",
  "/config/provider-tariffs/:id",
  "/config/provider-tariffs/:id/deactivate",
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
  // The merchant portal's own reads of its received payments (collections), from
  // stride-collection-service's ReceivedPaymentLookupController.
  "/payments/c2b",
  "/payments/c2b/:publicId",
  // `POST /charge` is never called directly: a payment-request push always goes through Finance's
  // `/collections/push` below. Listed so the read-only guard is tested against the route that
  // would start one.
  "/charge",
  // The merchant portal's own reads of its services and paybill/till links, for the "Request a
  // payment" dialog's pickers (stride-collection-service's PaymentRequestLookupController).
  "/charge/services",
  "/charge/accounts",
  // payout-service, called directly (lib/api/payout-service.ts). Its `/config/**` routes share the
  // templates above; the payout client sends them to payout-service instead.
  // `POST /payout` is never called: it answers only Finance, and is listed so the read-only guard
  // is tested against the route that would send money. `GET /payout` and below are the merchant
  // portal's own reads of its payouts, charges and attempts (stride-payout-service's
  // PayoutRequestController).
  "/payout",
  "/payout/:payoutId",
  "/payout/:payoutId/charges",
  "/payout/:payoutId/attempts",
  "/payout/accounts",
  "/payout/services",
  "/ops/payouts",
  "/ops/payouts/accounts",
  "/ops/payouts/accounts/system",
  "/ops/payouts/charges",
  "/ops/payouts/dashboard",
  "/ops/payouts/unknown",
  "/ops/payouts/:payoutId",
  "/ops/payouts/:payoutId/attempts",
  "/ops/payouts/:payoutId/charges",
  "/ops/payouts/:payoutId/callbacks",
  // finance-service, called directly and read-only (lib/api/finance-service.ts).
  "/reports/dashboard",
  "/reports/revenue",
  "/reports/accounts",
  "/reports/accounts/:accountId/statement",
  "/reports/entries",
  "/reports/entries/:journalEntryId",
  "/reports/holds",
  "/reports/merchant-balances",
  "/reports/float",
  "/reports/reconcile-findings",
  "/reports/controls",
  "/reports/health",
  "/holds/float-funding",
  "/holds/float-withdrawal",
  "/holds/collection-settlement",
  "/ops/refunds",
  "/ops/refunds/:refundId/approve",
  "/ops/refunds/:refundId/reject",
  "/ops/platform-payments",
  "/ops/platform-payments/:paymentId/approve",
  "/ops/platform-payments/:paymentId/reject",
  "/ops/adjustments",
  "/ops/adjustments/:adjustmentId",
  "/ops/adjustments/:adjustmentId/approve",
  "/ops/adjustments/:adjustmentId/reject",
  "/ops/entries/:entryId/reversal",
  // The merchant portal's own balance read, payout initiation and payment-request push
  // (stride-finance-service's MerchantBalanceController, MerchantPayoutController and
  // MerchantCollectionPushController).
  "/balance",
  "/payouts",
  "/collections/push",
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
  /** The signed-in staff user acting, sent as `X-User-Id` on routes that need an actor; set on the server only. */
  actorId?: number;
  /**
   * The submission's `Idempotency-Key` (contract → Idempotency). Writes always carry one: the
   * form's key when it passes one, so a retried submission has one effect, else one per request.
   */
  idempotencyKey?: string;
}

export interface ApiTransport {
  request<T>(request: ApiRequest<unknown>, schema: z.ZodType<T>): Promise<T>;
}
