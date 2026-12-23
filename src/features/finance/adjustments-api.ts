import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createFinanceServiceClient } from "@/lib/api/finance-service";
import { envelope, read, type ServiceRead } from "@/features/collections/service/api";
import { write } from "./refunds-api";
import type {
  Adjustment,
  AdjustmentBody,
  AdjustmentRow,
  AdjustmentStatus,
  StaffRef,
} from "./adjustments";

/*
 * finance-service's ops adjustment routes (`/ops/adjustments/**`, `/ops/entries/:id/reversal`):
 * maker-checker manual journals. Preparing (or asking to reverse an entry) saves a proposal and posts
 * nothing; only another user's approval posts it. Each call names the signed-in user as the actor;
 * Finance refuses the preparer's own approval (SAME_ACTOR) and a proposal no longer waiting
 * (ADJUSTMENT_NOT_PENDING).
 */

const LABEL = "adjustments";
const amount = z.string();

/** LedgerAdjustmentView: every route answers one, the list an array of them. */
const adjustmentSchema = z.object({
  adjustmentId: z.string(),
  reference: z.string(),
  sourceReference: z.string(),
  description: z.string(),
  currency: z.string(),
  totalAmount: amount,
  reversesEntryId: z.number().nullable(),
  /** PAYOUT_RETURNED for a payout return; null, or absent from an older Finance, otherwise. */
  entryType: z.string().nullish(),
  status: z.string(),
  proposedBy: z.number(),
  decidedBy: z.number().nullable(),
  rejectionReason: z.string().nullable(),
  journalEntryId: z.number().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lines: z.array(
    z.object({
      accountId: z.number(),
      accountName: z.string().nullable(),
      accountType: z.string().nullable(),
      balance: amount.nullable(),
      accountStatus: z.string().nullable(),
      debit: amount,
      credit: amount,
    })
  ),
});

export type AdjustmentView = z.infer<typeof adjustmentSchema>;

/** Finance's times are UTC without a zone; mark them so they never read as local time. */
const utc = (at: string) => (/(Z|[+-]\d{2}:\d{2})$/.test(at) ? at : `${at}Z`);

/** "You" for the signed-in user, so the preparer sees at once that someone else must decide. */
const staff = (id: number, selfId: number): StaffRef => ({
  id,
  name: id === selfId ? "You" : `Ops user #${id}`,
});

/** A list row, from the signed-in user's side. */
export function toAdjustmentRow(view: AdjustmentView, selfId: number): AdjustmentRow {
  return {
    id: view.adjustmentId,
    reference: view.reference,
    status: view.status,
    currency: view.currency,
    totalAmount: view.totalAmount,
    description: view.description,
    sourceReference: view.sourceReference,
    reversesEntryId: view.reversesEntryId,
    payoutReturn: view.entryType === "PAYOUT_RETURNED",
    requestedBy: staff(view.proposedBy, selfId),
    createdAt: utc(view.createdAt),
    decidedBy: view.decidedBy === null ? null : staff(view.decidedBy, selfId),
    decidedAt: view.decidedBy === null ? null : utc(view.updatedAt),
    decisionReason: view.rejectionReason,
    ledgerEntryId: view.journalEntryId,
    updatedAt: utc(view.updatedAt),
    lineCount: view.lines.length,
  };
}

/** Finance's view as the screens read it, from the signed-in user's side. */
export function toAdjustment(view: AdjustmentView, selfId: number): Adjustment {
  const waiting = view.status === "PENDING_APPROVAL";
  const own = view.proposedBy === selfId;
  return {
    ...toAdjustmentRow(view, selfId),
    lines: view.lines.map((line) => ({
      account: {
        id: line.accountId,
        name: line.accountName ?? `Account #${line.accountId}`,
        accountType: line.accountType ?? "",
        balance: line.balance,
        status: line.accountStatus,
      },
      debit: line.debit,
      credit: line.credit,
    })),
    canDecide: waiting && !own,
    cannotDecideReason: waiting && own ? "You prepared this adjustment" : null,
  };
}

/** Adjustments in one status (up to 200): the queue oldest first, the history newest first. */
export function listAdjustments(
  client: ApiClient,
  actorId: number,
  status: AdjustmentStatus
): Promise<ServiceRead<AdjustmentView[]>> {
  return read("GET /ops/adjustments", async () => {
    const reply = await client.request(
      {
        method: "GET",
        path: "/ops/adjustments",
        routeTemplate: "/ops/adjustments",
        query: { status },
        actorId,
      },
      envelope(z.array(adjustmentSchema))
    );
    return reply.payload;
  });
}

export function getAdjustment(
  client: ApiClient,
  actorId: number,
  adjustmentId: string
): Promise<ServiceRead<AdjustmentView>> {
  return read("GET /ops/adjustments/:adjustmentId", async () => {
    const reply = await client.request(
      {
        method: "GET",
        path: `/ops/adjustments/${adjustmentId}`,
        routeTemplate: "/ops/adjustments/:adjustmentId",
        actorId,
      },
      envelope(adjustmentSchema)
    );
    return reply.payload;
  });
}

/**
 * Saves the adjustment waiting for another person. `reference` is the submission's idempotency key;
 * amounts go as JSON numbers of whole units.
 */
export const proposeAdjustment = (
  client: ApiClient,
  actorId: number,
  reference: string,
  body: AdjustmentBody
) =>
  write(
    client,
    "/ops/adjustments",
    "/ops/adjustments",
    actorId,
    {
      reference,
      sourceReference: body.source_reference,
      description: body.description,
      currency: body.currency,
      lines: body.lines.map((line) =>
        "debit" in line
          ? { accountId: line.account_id, debit: Number(line.debit) }
          : { accountId: line.account_id, credit: Number(line.credit) }
      ),
    },
    adjustmentSchema,
    LABEL
  );

/** Asks to reverse a posted entry: an adjustment of its mirrored lines, approved like any other. */
export const proposeReversal = (
  client: ApiClient,
  actorId: number,
  entryId: number,
  reference: string,
  reason: string
) =>
  write(
    client,
    `/ops/entries/${entryId}/reversal`,
    "/ops/entries/:entryId/reversal",
    actorId,
    { reference, reason },
    adjustmentSchema,
    LABEL
  );

export const approveAdjustment = (client: ApiClient, actorId: number, adjustmentId: string) =>
  write(
    client,
    `/ops/adjustments/${adjustmentId}/approve`,
    "/ops/adjustments/:adjustmentId/approve",
    actorId,
    {},
    adjustmentSchema,
    LABEL
  );

export const rejectAdjustment = (
  client: ApiClient,
  actorId: number,
  adjustmentId: string,
  reason: string
) =>
  write(
    client,
    `/ops/adjustments/${adjustmentId}/reject`,
    "/ops/adjustments/:adjustmentId/reject",
    actorId,
    { reason },
    adjustmentSchema,
    LABEL
  );

/** A client for finance-service's ops routes (the ops token and actor are added per request). */
export const adjustmentsClient = (): ApiClient => createFinanceServiceClient();
