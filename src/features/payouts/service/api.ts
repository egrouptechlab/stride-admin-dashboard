import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { withPayoutServiceApi } from "@/lib/api/payout-service";
import { prettyExactJson } from "@/lib/exact-json";
import { envelope, read, type ServiceRead } from "@/features/collections/service/api";
import {
  maskIdentifier,
  maskSensitive,
  type PayoutPage,
  type PayoutQuery,
  type PayoutRow,
  type ServiceFields,
} from "./model";

/*
 * payout-service's payout reads, called directly (lib/api/payout-service.ts). The merchant
 * routes (`/payout/**`) answer with the record itself, not the `{ payload }` envelope, and page
 * the Spring way (`content`, `totalElements`, page numbers from 0). `/ops/**` uses the envelope.
 * Every read masks phone and account numbers before returning (rule 2).
 */

const text = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((value) => (value === null || value === undefined ? null : String(value)));

const recordSchema = z.record(z.string(), z.unknown());

/** The fields the list uses; the rest stay in the raw record. */
const payoutSchema = z
  .object({
    payoutId: z.union([z.string(), z.number()]).transform(String),
    status: z.string(),
    merchantTransactionId: text,
    reference: text,
    merchantId: z.number().int().nullish(),
    merchantTradingName: text,
    merchantCode: text,
    serviceCode: text,
    payoutAccountIdentifier: text,
    payoutAccountName: text,
    providerName: text,
    destinationType: text,
    method: text,
    phone: text,
    recipientIdentifier: text,
    recipientName: text,
    merchantBillRef: text,
    businessAccountRef: text,
    accountReference: text,
    amount: text,
    currency: text,
    submittedAt: text,
    createdAt: text,
    completedAt: text,
    resultDescription: text,
    statusDescription: text,
  })
  .passthrough();

const springPage = <T extends z.ZodType>(item: T) =>
  z.object({
    content: z.array(item),
    totalElements: z.number().int(),
    // payout-service sends the page number (from 0) as `page`; Spring's own name is `number`.
    page: z.number().int().optional(),
    number: z.number().int().optional(),
    size: z.number().int().optional(),
  });

/** The row the screens show, with the recipient masked. */
function toRow(payout: z.output<typeof payoutSchema>): PayoutRow {
  const recipient = payout.recipientIdentifier ?? payout.phone;
  return {
    payoutId: payout.payoutId,
    status: payout.status,
    merchantTransactionId: payout.merchantTransactionId,
    reference: payout.reference,
    merchantId: payout.merchantId ?? null,
    merchantTradingName: payout.merchantTradingName,
    merchantCode: payout.merchantCode,
    serviceCode: payout.serviceCode,
    payoutAccountIdentifier: payout.payoutAccountIdentifier,
    payoutAccountName: payout.payoutAccountName,
    providerName: payout.providerName,
    destinationType: payout.destinationType ?? payout.method,
    recipient: recipient ? maskIdentifier(recipient) : null,
    recipientName: payout.recipientName,
    // The service's name for it has varied; the paybill account reference is not masked.
    merchantBillRef: payout.merchantBillRef ?? payout.businessAccountRef ?? payout.accountReference,
    amount: payout.amount,
    currency: payout.currency,
    submittedAt: payout.submittedAt ?? payout.createdAt,
    completedAt: payout.completedAt,
    resultDescription: payout.resultDescription ?? payout.statusDescription,
  };
}

function toPage<T>(
  page: { content: T[]; totalElements: number; page?: number; number?: number; size?: number },
  fallbackSize: number
): PayoutPage<T> {
  return {
    records: page.content,
    page: (page.page ?? page.number ?? 0) + 1,
    size: page.size ?? fallbackSize,
    total: page.totalElements,
  };
}

/** The list's query as payout-service's parameters (page numbers from 0). */
export function payoutParams(query: PayoutQuery, overrides: Partial<PayoutQuery> = {}) {
  const q = { ...query, ...overrides };
  return {
    status: q.status || undefined,
    destinationType: q.destinationType || undefined,
    serviceCode: q.serviceCode || undefined,
    payoutAccountIdentifier: q.payoutAccountIdentifier || undefined,
    merchantTransactionId: q.merchantTransactionId || undefined,
    submittedFrom: q.fromDay || undefined,
    submittedTo: q.toDay || undefined,
    page: q.page - 1,
    size: q.size,
  };
}

export function createPayoutLookupApi(client: ApiClient, token: string) {
  /** A payout's sub-list (attempts, charges, callbacks), masked. */
  const subList = (payoutId: string, leaf: "attempts" | "charges" | "callbacks") =>
    read(`GET /payout/{id}/${leaf}`, async () => {
      const rows = await client.request(
        {
          method: "GET",
          path: `/payout/${encodeURIComponent(payoutId)}/${leaf}`,
          routeTemplate: `/payout/:payoutId/${leaf}`,
          token,
        },
        z.array(recordSchema)
      );
      return maskSensitive(rows) as ServiceFields[];
    });

  return {
    /** `GET /payout` for the configured organisation, filtered and paged by the service. */
    list(query: PayoutQuery): Promise<ServiceRead<PayoutPage<PayoutRow>>> {
      return read("GET /payout", async () => {
        const page = await client.request(
          {
            method: "GET",
            path: "/payout",
            routeTemplate: "/payout",
            query: payoutParams(query),
            token,
          },
          springPage(payoutSchema)
        );
        const shaped = toPage(page, query.size);
        return { ...shaped, records: shaped.records.map(toRow) };
      });
    },

    /** How many payouts match: one row requested, `totalElements` read. */
    count(query: PayoutQuery, status: string): Promise<ServiceRead<number>> {
      return read("GET /payout", async () => {
        const page = await client.request(
          {
            method: "GET",
            path: "/payout",
            routeTemplate: "/payout",
            query: { ...payoutParams(query, { status, page: 1 }), size: 1 },
            token,
          },
          springPage(z.unknown())
        );
        return page.totalElements;
      });
    },

    /** `GET /payout/{id}`: the row, and the response as received with numbers masked. */
    payout(payoutId: string): Promise<ServiceRead<{ row: PayoutRow; body: string }>> {
      return read("GET /payout/{id}", async () => {
        const raw = await client.request(
          {
            method: "GET",
            path: `/payout/${encodeURIComponent(payoutId)}`,
            routeTemplate: "/payout/:payoutId",
            token,
          },
          recordSchema
        );
        return {
          row: toRow(payoutSchema.parse(raw)),
          body: prettyExactJson(JSON.stringify(maskSensitive(raw))),
        };
      });
    },

    attempts: (payoutId: string) => subList(payoutId, "attempts"),
    charges: (payoutId: string) => subList(payoutId, "charges"),
    callbacks: (payoutId: string) => subList(payoutId, "callbacks"),

    /** The organisation's payout sources (`GET /payout/accounts`), masked. */
    accounts(): Promise<ServiceRead<ServiceFields[]>> {
      return read("GET /payout/accounts", async () =>
        maskSensitive(
          await client.request(
            { method: "GET", path: "/payout/accounts", routeTemplate: "/payout/accounts", token },
            z.array(recordSchema)
          )
        )
      );
    },

    /** Payouts stuck with an UNKNOWN provider outcome, across merchants, oldest first. */
    unknown(page: number, size: number): Promise<ServiceRead<PayoutPage<PayoutRow>>> {
      return read("GET /ops/payouts/unknown", async () => {
        const body = await client.request(
          {
            method: "GET",
            path: "/ops/payouts/unknown",
            routeTemplate: "/ops/payouts/unknown",
            query: { page: page - 1, size },
            token,
          },
          envelope(springPage(payoutSchema))
        );
        const shaped = toPage(body.payload, size);
        return { ...shaped, records: shaped.records.map(toRow) };
      });
    },
  };
}

export type PayoutLookupApi = ReturnType<typeof createPayoutLookupApi>;

/** payout-service's payout reads for the signed-in user. */
export const payoutLookupApi = () => withPayoutServiceApi(createPayoutLookupApi);
