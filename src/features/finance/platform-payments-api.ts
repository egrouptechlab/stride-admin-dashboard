import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createFinanceServiceClient } from "@/lib/api/finance-service";
import { envelope, read, type ServiceRead } from "@/features/collections/service/api";
import { write } from "./refunds-api";
import type { PlatformPayment } from "./platform-payments";

/*
 * finance-service's ops platform payment routes (`/ops/platform-payments/**`): the list, and the
 * three writes. Finance keeps no payee list: each payment carries its own payee and destination.
 * Each call names the signed-in user as the actor; Finance refuses a second decision by the
 * proposer (SAME_ACTOR) and a payment that is no longer waiting (PLATFORM_PAYMENT_NOT_PENDING).
 */

const LABEL = "platform-payments";

/** PlatformPaymentView: the list's rows, and what propose and reject answer. */
export const platformPaymentSchema = z.object({
  paymentId: z.string(),
  reference: z.string(),
  payeeName: z.string(),
  destinationType: z.enum(["MPESA", "BANK", "PAYBILL", "TILL", "IM_ACCOUNT"]),
  phoneNumber: z.string().nullable(),
  bankCode: z.string().nullable(),
  bankAccountNumber: z.string().nullable(),
  bankAccountName: z.string().nullable(),
  shortCode: z.string().nullable(),
  accountReference: z.string().nullable(),
  payoutAccountId: z.number(),
  payoutAccountIdentifier: z.string().nullable(),
  amount: z.string(),
  currency: z.string(),
  narration: z.string(),
  invoiceReference: z.string().nullable(),
  status: z.string(),
  proposedBy: z.number().nullable(),
  approvedBy: z.number().nullable(),
  rejectedBy: z.number().nullable(),
  rejectionReason: z.string().nullable(),
  failureCode: z.string().nullable(),
  createdAt: z.string(),
}) satisfies z.ZodType<PlatformPayment>;

/** What approve answers (HTTP 202): the fee and total debit only once something is held. */
export const approveResultSchema = z.object({
  paymentId: z.string(),
  status: z.string(),
  amount: z.string(),
  providerFee: z.string().nullable(),
  totalDebit: z.string().nullable(),
  /** Why, for a REFUSED or FAILED payment. */
  failureCode: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
});

export type PlatformApproveResult = z.infer<typeof approveResultSchema>;

/** The body Finance takes to propose; `amount` is a JSON number of whole units. */
export type ProposePlatformPaymentBody = {
  reference: string;
  payeeName: string;
  destinationType: "MPESA" | "BANK" | "PAYBILL" | "TILL" | "IM_ACCOUNT";
  phoneNumber?: string;
  bankCode?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  shortCode?: string;
  accountReference?: string;
  payoutAccountId: number;
  payoutAccountIdentifier: string;
  amount: number;
  currency: "KES";
  narration: string;
  invoiceReference?: string;
};

/** Payments in one status, oldest first (up to 200); waiting for approval unless asked otherwise. */
export function listPlatformPayments(
  client: ApiClient,
  actorId: number,
  status = "PENDING_APPROVAL"
): Promise<ServiceRead<PlatformPayment[]>> {
  return read("GET /ops/platform-payments", async () => {
    const reply = await client.request(
      {
        method: "GET",
        path: "/ops/platform-payments",
        routeTemplate: "/ops/platform-payments",
        query: { status },
        actorId,
      },
      envelope(z.array(platformPaymentSchema))
    );
    return reply.payload;
  });
}

export const proposePlatformPayment = (
  client: ApiClient,
  actorId: number,
  body: ProposePlatformPaymentBody
) =>
  write(
    client,
    "/ops/platform-payments",
    "/ops/platform-payments",
    actorId,
    body,
    platformPaymentSchema,
    LABEL
  );

export const approvePlatformPayment = (client: ApiClient, actorId: number, paymentId: string) =>
  write(
    client,
    `/ops/platform-payments/${paymentId}/approve`,
    "/ops/platform-payments/:paymentId/approve",
    actorId,
    {},
    approveResultSchema,
    LABEL
  );

export const rejectPlatformPayment = (
  client: ApiClient,
  actorId: number,
  paymentId: string,
  reason: string
) =>
  write(
    client,
    `/ops/platform-payments/${paymentId}/reject`,
    "/ops/platform-payments/:paymentId/reject",
    actorId,
    { reason },
    platformPaymentSchema,
    LABEL
  );

/** A client for finance-service's ops routes (the ops token and actor are added per request). */
export const platformPaymentsClient = (): ApiClient => createFinanceServiceClient();
