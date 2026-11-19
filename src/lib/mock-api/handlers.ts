import "server-only";
import { API_ROUTE_TEMPLATES, type ApiRequest } from "../api/transport";
import { getEffectiveGrants } from "../auth/permissions";
import { type MockContext } from "./context";
import { envelope } from "./core";
import { handleCurrentUser, handleSessionRoutes, SESSION_EXPIRED } from "./routes/auth";
import { handleAuditLogs } from "./routes/audit-logs";
import { handleCollections } from "./routes/collections";
import { handlePayoutApprovals } from "./routes/payout-approvals";
import { handlePayoutAttention } from "./routes/payout-attention";
import { handlePayoutDashboard } from "./routes/payout-dashboard";
import { handlePayoutScreening } from "./routes/payout-screening";
import { handlePayoutBatches } from "./routes/payout-batches";
import { handlePayoutBeneficiaries } from "./routes/payout-beneficiaries";
import { handlePayoutFloat } from "./routes/payout-float";
import { handlePayoutRouting } from "./routes/payout-routing";
import { handlePayoutFeePlans } from "./routes/payout-fee-plans";
import { handlePayoutWebhooks } from "./routes/payout-webhooks";
import { handlePayouts } from "./routes/payouts";
import { handleDashboard } from "./routes/dashboard";
import { handleFeePlans } from "./routes/fee-plans";
import { handleMessages } from "./routes/messages";
import { handleProviders } from "./routes/providers";
import { handlePushes } from "./routes/pushes";
import { handleSuspense } from "./routes/suspense";
import { handleWebhooks } from "./routes/webhooks";
import { handleLedger } from "./routes/ledger";
import { handleLedgerAdjustments } from "./routes/ledger-adjustments";
<<<<<<< HEAD
import { handleLedgerDashboard } from "./routes/ledger-dashboard";
import { handleLedgerFloat } from "./routes/ledger-float";
=======
>>>>>>> feature/04-finance-adjustments
import { handleReconciliation } from "./routes/reconciliation";
import { handleRevenue } from "./routes/revenue";
import { handleMerchants } from "./routes/merchants";
import { handleRoles } from "./routes/roles";
import { handleSearch } from "./routes/search";
import { handleStaff } from "./routes/staff";
import { getMockStore, resolveMockToken } from "./store";
import { type ApiEnvelope } from "@/types/api";

/** A signed-in route family: returns its reply when it owns the path, `undefined` to pass. */
export type MockRoute = (ctx: MockContext) => ApiEnvelope<unknown> | undefined;

/** The signed-in routes, in order. Feature briefs add theirs here. */
const routes: MockRoute[] = [
  handleCurrentUser,
  handleSearch,
  handleRoles,
  handleStaff,
  handleAuditLogs,
  handleMerchants,
  // Before the read-only collections family: the suspense queue takes writes.
  handleSuspense,
  handleWebhooks,
  handleMessages,
  handleProviders,
  handleFeePlans,
  handleDashboard,
  handlePushes,
  handleCollections,
  handleReconciliation,
  // Before the ledger reads: entries and adjustments take writes.
  handleLedgerAdjustments,
<<<<<<< HEAD
  handleLedgerFloat,
  handleLedgerDashboard,
  handleRevenue,
=======
>>>>>>> feature/04-finance-adjustments
  handleLedger,
  handlePayoutDashboard,
  handlePayoutApprovals,
  handlePayoutScreening,
  handlePayoutBatches,
  handlePayoutBeneficiaries,
  // Before the read-only payout routes: status queries and retries are writes.
  handlePayoutAttention,
  handlePayoutRouting,
  handlePayoutFloat,
  handlePayoutFeePlans,
  handlePayoutWebhooks,
  handlePayouts,
];

/**
 * In-process stand-in for the portal BFF (docs/psp-api-contract.md). Public auth routes run
 * first; every other route needs a live token (401) and at least one grant (403), then the
 * route families answer in order. Anything else is 404, like the BFF.
 */
export async function handleMockRequest(
  request: ApiRequest<unknown>
): Promise<ApiEnvelope<unknown>> {
  const store = getMockStore();
  const url = new URL(request.path, "http://mock.invalid");
  if (!request.path.startsWith("/") || url.origin !== "http://mock.invalid") return envelope(404);
  for (const [key, value] of Object.entries(request.query ?? {}))
    if (value !== undefined) url.searchParams.set(key, String(value));
  const fits = new RegExp("^" + request.routeTemplate.replace(/:[^/]+/g, "[^/]+") + "$");
  if (!API_ROUTE_TEMPLATES.includes(request.routeTemplate) || !fits.test(url.pathname))
    return envelope(404);
  const parts = url.pathname.split("/").filter(Boolean);
  const base = { request, store, url, query: url.searchParams, parts, userId: 0, grants: [] };
  const publicReply = handleSessionRoutes(base);
  if (publicReply) return publicReply;
  // A missing, expired or revoked token is 401, so the portal refreshes; 403 means no access.
  const userId = resolveMockToken(request.token);
  if (userId === undefined) return envelope(401, null, SESSION_EXPIRED);
  const grants = getEffectiveGrants(userId, store);
  if (!grants.length) return envelope(403);
  const ctx: MockContext = { ...base, userId, grants };
  for (const route of routes) {
    const reply = route(ctx);
    if (reply) return reply;
  }
  return envelope(404);
}
