import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createFinanceServiceClient } from "@/lib/api/finance-service";
import { ApiTransportError } from "@/lib/api/live-transport";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { envelope, read, type ServiceRead } from "@/features/collections/service/api";
import type { OpsRefund } from "./refunds";

export type { ServiceRead };

/*
 * finance-service's ops refund routes (`/ops/refunds/**`): the queue, and the three writes. Each
 * call names the signed-in user as the actor; finance-service refuses a second decision by the
 * proposer (SAME_ACTOR) and a refund that is no longer waiting (REFUND_NOT_PENDING).
 */

/** OpsRefundView: the queue's rows, and what propose and reject answer. */
const opsRefundSchema = z.object({
  refundId: z.string(),
  receiptId: z.string(),
  organisationId: z.number(),
  amount: z.string(),
  reason: z.string(),
  status: z.string(),
  proposedBy: z.number().nullable(),
  approvedBy: z.number().nullable(),
  rejectedBy: z.number().nullable(),
  rejectionReason: z.string().nullable(),
  failureCode: z.string().nullable(),
  createdAt: z.string(),
}) satisfies z.ZodType<OpsRefund>;

/** What approve answers (MerchantRefundResult): the fee and total debit only while something is held. */
const refundResultSchema = z.object({
  refundId: z.string(),
  status: z.string(),
  amount: z.string(),
  providerFee: z.string().nullable(),
  totalDebit: z.string().nullable(),
  failureCode: z.string().nullable(),
});

export type RefundResult = z.infer<typeof refundResultSchema>;

/** A refusal: the service's own status, code and words, or the portal's for a call that failed. */
export type RefundRefusal = { ok: false; status: number; code?: string; message: string };

/** A write's data, or why it didn't happen. */
export type RefundWrite<T> = { ok: true; data: T } | RefundRefusal;

/** The call may have reached Finance and been applied; only a fresh read says. */
export const FINANCE_NO_ANSWER =
  "Finance didn't answer. Refresh before trying again — it may have gone through.";
export const COULD_NOT_SAVE = "Could not save this change. Try again.";

/**
 * Only Finance's own answer (an HTTP refusal) keeps its status, code and words. Anything else — a
 * timeout, no connection, a missing token or actor, a reply the schema can't read — never reaches
 * the screen as raw transport text, and is always 502 or more so it can't read as a success. The
 * detail goes to the server log: route, kind, status and the transport's message, never a body.
 */
export function refusal(
  error: unknown,
  routeTemplate: ApiRouteTemplate,
  logLabel = "refunds"
): RefundRefusal {
  if (error instanceof ApiTransportError && error.kind === "http") {
    let body: { errorCode?: unknown; message?: unknown } = {};
    try {
      body = error.body ? (JSON.parse(error.body) as typeof body) : {};
    } catch {
      body = {};
    }
    return {
      ok: false,
      status: error.status !== undefined && error.status >= 400 ? error.status : 502,
      ...(typeof body.errorCode === "string" ? { code: body.errorCode } : {}),
      message: typeof body.message === "string" && body.message ? body.message : error.message,
    };
  }
  const transport = error instanceof ApiTransportError ? error : undefined;
  console.error(`[${logLabel}]`, {
    routeTemplate,
    kind: transport?.kind ?? "unexpected",
    status: transport?.status,
    message: error instanceof Error ? error.message : String(error),
  });
  // A timeout, or a send that failed on the way (a network error with a cause), may have landed.
  const unanswered =
    transport?.kind === "timeout" ||
    (transport?.kind === "network" && transport.cause !== undefined);
  return unanswered
    ? { ok: false, status: 504, message: FINANCE_NO_ANSWER }
    : { ok: false, status: 502, message: COULD_NOT_SAVE };
}

export async function write<T>(
  client: ApiClient,
  path: string,
  routeTemplate: ApiRouteTemplate,
  actorId: number,
  body: Record<string, unknown>,
  schema: z.ZodType<T>,
  logLabel = "refunds"
): Promise<RefundWrite<T>> {
  try {
    const reply = await client.request(
      { method: "POST", path, routeTemplate, body, actorId },
      envelope(schema)
    );
    return { ok: true, data: reply.payload };
  } catch (error) {
    return refusal(error, routeTemplate, logLabel);
  }
}

/** Refunds in one status, oldest first (up to 200); waiting for approval unless asked otherwise. */
export function listPendingRefunds(
  client: ApiClient,
  actorId: number,
  status = "PENDING_APPROVAL"
): Promise<ServiceRead<OpsRefund[]>> {
  return read("GET /ops/refunds", async () => {
    const reply = await client.request(
      {
        method: "GET",
        path: "/ops/refunds",
        routeTemplate: "/ops/refunds",
        query: { status },
        actorId,
      },
      envelope(z.array(opsRefundSchema))
    );
    return reply.payload;
  });
}

export const proposeRefund = (
  client: ApiClient,
  actorId: number,
  body: { receiptId: string; amount: string; reason: string }
) => write(client, "/ops/refunds", "/ops/refunds", actorId, body, opsRefundSchema);

export const approveRefund = (client: ApiClient, actorId: number, refundId: string) =>
  write(
    client,
    `/ops/refunds/${refundId}/approve`,
    "/ops/refunds/:refundId/approve",
    actorId,
    {},
    refundResultSchema
  );

export const rejectRefund = (
  client: ApiClient,
  actorId: number,
  refundId: string,
  reason: string
) =>
  write(
    client,
    `/ops/refunds/${refundId}/reject`,
    "/ops/refunds/:refundId/reject",
    actorId,
    { reason },
    opsRefundSchema
  );

/** A client for finance-service's ops routes (the ops token and actor are added per request). */
export const refundsClient = (): ApiClient => createFinanceServiceClient();
