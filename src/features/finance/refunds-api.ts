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
  createdAt: z.string(),
});

const refundResultSchema = z.object({
  refundId: z.string(),
  status: z.string(),
  amount: z.string(),
  providerFee: z.string(),
  totalDebit: z.string(),
});

export type RefundResult = z.infer<typeof refundResultSchema>;

/** A write's data, or the service's refusal with the code it gave. */
export type RefundWrite<T> =
  { ok: true; data: T } | { ok: false; status: number; code?: string; message: string };

/** The refusal's own words and code, from the error envelope the transport kept. */
function refusal(error: unknown): { ok: false; status: number; code?: string; message: string } {
  if (error instanceof ApiTransportError) {
    let body: { errorCode?: unknown; message?: unknown } = {};
    try {
      body = error.body ? (JSON.parse(error.body) as typeof body) : {};
    } catch {
      body = {};
    }
    return {
      ok: false,
      status: error.status ?? 500,
      ...(typeof body.errorCode === "string" ? { code: body.errorCode } : {}),
      message: typeof body.message === "string" && body.message ? body.message : error.message,
    };
  }
  return {
    ok: false,
    status: 500,
    message: error instanceof Error ? error.message : "The call failed",
  };
}

async function write(
  client: ApiClient,
  path: string,
  routeTemplate: ApiRouteTemplate,
  actorId: number,
  body: Record<string, unknown>
): Promise<RefundWrite<RefundResult>> {
  try {
    const reply = await client.request(
      { method: "POST", path, routeTemplate, body, actorId },
      envelope(refundResultSchema)
    );
    return { ok: true, data: reply.payload };
  } catch (error) {
    return refusal(error);
  }
}

/** Refunds waiting for a second person. */
export function listPendingRefunds(
  client: ApiClient,
  actorId: number
): Promise<ServiceRead<OpsRefund[]>> {
  return read("GET /ops/refunds", async () => {
    const reply = await client.request(
      {
        method: "GET",
        path: "/ops/refunds",
        routeTemplate: "/ops/refunds",
        query: { status: "PENDING_APPROVAL" },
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
) => write(client, "/ops/refunds", "/ops/refunds", actorId, body);

export const approveRefund = (client: ApiClient, actorId: number, refundId: string) =>
  write(client, `/ops/refunds/${refundId}/approve`, "/ops/refunds/:refundId/approve", actorId, {});

export const rejectRefund = (
  client: ApiClient,
  actorId: number,
  refundId: string,
  reason: string
) =>
  write(client, `/ops/refunds/${refundId}/reject`, "/ops/refunds/:refundId/reject", actorId, {
    reason,
  });

/** A client for finance-service's ops routes (the ops token and actor are added per request). */
export const refundsClient = (): ApiClient => createFinanceServiceClient();
