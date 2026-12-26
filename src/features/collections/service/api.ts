import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { ApiTransportError } from "@/lib/api/live-transport";
import { withPayoutServiceApi } from "@/lib/api/payout-service";
import { withSessionApi } from "@/lib/api/session-api";
import type { ConfigService } from "../config/model";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import {
  LIST_ENDPOINT,
  RECORD_ENDPOINT,
  type ChargeReportPage,
  type ChargeType,
  type Country,
  type Currency,
  type EndpointHealth,
  type FeePlan,
  type FeePlanTier,
  type LookupEndpoint,
  type LookupRow,
  type LookupSource,
  type MessagePage,
  type ServiceError,
  type ServicePage,
  type SuspenseCasePage,
  type SuspenseCaseResult,
  type SuspenseProposalInput,
  type WebhookDetail,
  type WebhookPage,
  type WebhookRow,
} from "./model";
import {
  chargeReportPageSchema,
  chargeTypeSchema,
  countrySchema,
  currencySchema,
  feePlanSchema,
  feePlanTierSchema,
  messageRowSchema,
  pageSchema,
  paymentRequestRowSchema,
  receiptRowSchema,
  suspenseCaseResultSchema,
  suspenseCaseRowSchema,
  webhookDetailSchema,
  webhookRowSchema,
} from "./schemas";

/** A read that either returned its data or failed with what the service answered. */
export type ServiceRead<T> = { ok: true; data: T } | { ok: false; error: ServiceError };

/** Runs one call, turning a transport failure into the service's status, words and body. */
export async function read<T>(endpoint: string, run: () => Promise<T>): Promise<ServiceRead<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    return { ok: false, error: serviceError(endpoint, error) };
  }
}

export function serviceError(endpoint: string, error: unknown): ServiceError {
  const known = error instanceof ApiTransportError;
  return {
    endpoint,
    status: known && error.status !== undefined ? error.status : null,
    message: error instanceof Error ? error.message : "The call failed",
    body: known ? (error.body ?? null) : null,
  };
}

function createMessagesApi(client: ApiClient, token: string) {
  return {
    /** `GET /reports/messages`: raw paybill messages (COL-03), the dashboard key, read-only. */
    messages(query: Record<string, string>): Promise<ServiceRead<MessagePage>> {
      return read("messages", async () => {
        const { payload } = await client.request(
          {
            method: "GET",
            path: "/reports/messages",
            routeTemplate: "/reports/messages",
            query,
            token,
          },
          envelope(pageSchema)
        );
        return {
          ...payload,
          records: payload.records.map((record) => messageRowSchema.parse(record)),
        };
      });
    },
  };
}

/** The messages api for the signed-in user. */
export const messagesApi = () => withSessionApi(createMessagesApi);

function createWebhooksApi(client: ApiClient, token: string) {
  return {
    /** `GET /reports/webhooks`: merchant webhook deliveries (COL-05), the dashboard key, read-only. */
    webhooks(query: Record<string, string>): Promise<ServiceRead<WebhookPage>> {
      return read("webhooks", async () => {
        const { payload } = await client.request(
          {
            method: "GET",
            path: "/reports/webhooks",
            routeTemplate: "/reports/webhooks",
            query,
            token,
          },
          envelope(pageSchema)
        );
        return {
          ...payload,
          records: payload.records.map((record) => webhookRowSchema.parse(record)),
        };
      });
    },
    /** `GET /reports/webhooks/:id`: one webhook's row, payload and every delivery attempt. */
    webhook(id: number): Promise<ServiceRead<WebhookDetail>> {
      return read(`GET /reports/webhooks/${id}`, async () => {
        const { payload } = await client.request(
          {
            method: "GET",
            path: `/reports/webhooks/${id}`,
            routeTemplate: "/reports/webhooks/:id",
            token,
          },
          envelope(webhookDetailSchema)
        );
        return payload;
      });
    },
    /** `POST /webhooks/:id/resend`: requeues a FAILED or DEAD webhook; 409 if it can't be. */
    resendWebhook(id: number): Promise<ServiceRead<WebhookRow>> {
      return read(`POST /webhooks/${id}/resend`, async () => {
        const { payload } = await client.request(
          {
            method: "POST",
            path: `/webhooks/${id}/resend`,
            routeTemplate: "/webhooks/:id/resend",
            token,
          },
          envelope(webhookRowSchema)
        );
        return payload;
      });
    },
  };
}

/** The webhooks api for the signed-in user. */
export const webhooksApi = () => withSessionApi(createWebhooksApi);

function createSuspenseApi(client: ApiClient, token: string) {
  return {
    /** `GET /reports/suspense-cases`: the checker's queue (COL-04), the dashboard key, read-only. */
    cases(query: Record<string, string>): Promise<ServiceRead<SuspenseCasePage>> {
      return read("suspense-cases", async () => {
        const { payload } = await client.request(
          {
            method: "GET",
            path: "/reports/suspense-cases",
            routeTemplate: "/reports/suspense-cases",
            query,
            token,
          },
          envelope(pageSchema)
        );
        return {
          ...payload,
          records: payload.records.map((record) => suspenseCaseRowSchema.parse(record)),
        };
      });
    },
    /**
     * `POST /suspense/receipts/:id/proposals`: a maker's proposed resolution for a suspense
     * receipt. Applies at once for a reversal, or an allocation under the approval threshold;
     * otherwise the case waits `PENDING_APPROVAL` for a different person to approve or reject.
     */
    propose(
      receiptPublicId: string,
      input: SuspenseProposalInput,
      actorId: number
    ): Promise<ServiceRead<SuspenseCaseResult>> {
      return read(`POST /suspense/receipts/${receiptPublicId}/proposals`, async () => {
        const { payload } = await client.request(
          {
            method: "POST",
            path: `/suspense/receipts/${receiptPublicId}/proposals`,
            routeTemplate: "/suspense/receipts/:receiptPublicId/proposals",
            body: {
              action: input.action,
              paymentRequestId: input.paymentRequestId,
              merchantServiceId: input.merchantServiceId,
              note: input.note,
            },
            actorId,
            token,
          },
          envelope(suspenseCaseResultSchema)
        );
        return payload;
      });
    },
    /** `POST /suspense/cases/:id/approve`: applies the pending proposal; 403 if `actorId` proposed it. */
    approve(caseId: number, actorId: number): Promise<ServiceRead<SuspenseCaseResult>> {
      return read(`POST /suspense/cases/${caseId}/approve`, async () => {
        const { payload } = await client.request(
          {
            method: "POST",
            path: `/suspense/cases/${caseId}/approve`,
            routeTemplate: "/suspense/cases/:caseId/approve",
            actorId,
            token,
          },
          envelope(suspenseCaseResultSchema)
        );
        return payload;
      });
    },
    /** `POST /suspense/cases/:id/reject`: declines the pending proposal, reopening the case for a new one. */
    reject(
      caseId: number,
      reason: string,
      actorId: number
    ): Promise<ServiceRead<SuspenseCaseResult>> {
      return read(`POST /suspense/cases/${caseId}/reject`, async () => {
        const { payload } = await client.request(
          {
            method: "POST",
            path: `/suspense/cases/${caseId}/reject`,
            routeTemplate: "/suspense/cases/:caseId/reject",
            body: { reason },
            actorId,
            token,
          },
          envelope(suspenseCaseResultSchema)
        );
        return payload;
      });
    },
  };
}

/** The suspense api for the signed-in user. */
export const suspenseApi = () => withSessionApi(createSuspenseApi);

/*
 * collection-service's back-office lookup routes (GET /reports/payment-requests,
 * GET /reports/received-payments and their /{publicId} reads), through the portal's API client like
 * every other module: dashboard key, every merchant, suspense receipts included. The client sends these routes
 * to collection-service live in every mode (lib/api/collection-service-transport.ts).
 *
 * Every call returns its data or what the service answered (HTTP status and body), plus a health
 * line: nothing fails silently, and one broken endpoint never hides the others.
 */

export type ServiceResult<T> =
  | { ok: true; data: T; health: EndpointHealth }
  | { ok: false; error: ServiceError; health: EndpointHealth };

export const envelope = <T extends z.ZodType>(payload: T) =>
  z.object({ success: z.boolean().optional(), message: z.string().nullish(), payload });

const ROUTES: Record<
  LookupSource,
  { list: ApiRouteTemplate; record: ApiRouteTemplate; path: string }
> = {
  requests: {
    list: "/reports/payment-requests",
    record: "/reports/payment-requests/:publicId",
    path: "/reports/payment-requests",
  },
  receipts: {
    list: "/reports/received-payments",
    record: "/reports/received-payments/:publicId",
    path: "/reports/received-payments",
  },
};

export function createLookupApi(client: ApiClient, token: string) {
  async function call<T>(
    endpoint: LookupEndpoint,
    run: () => Promise<T>
  ): Promise<ServiceResult<T>> {
    const startedAt = performance.now();
    const health = (status: number | null, ok: boolean): EndpointHealth => ({
      endpoint,
      status,
      ok,
      durationMs: Math.round(performance.now() - startedAt),
      at: new Date().toISOString(),
    });
    try {
      const data = await run();
      return { ok: true, data, health: health(200, true) };
    } catch (error) {
      const failure = serviceError(endpoint, error);
      return { ok: false, error: failure, health: health(failure.status, false) };
    }
  }

  const readRow = (source: LookupSource, record: unknown): LookupRow =>
    source === "requests"
      ? { source, row: paymentRequestRowSchema.parse(record), raw: record }
      : { source, row: receiptRowSchema.parse(record), raw: record };

  const list = (source: LookupSource, query: Record<string, string>) =>
    client.request(
      {
        method: "GET",
        path: ROUTES[source].path,
        routeTemplate: ROUTES[source].list,
        query,
        token,
      },
      envelope(pageSchema)
    );

  return {
    /**
     * `GET /reports/payment-requests` or `GET /reports/received-payments` with the service's own
     * query parameters.
     */
    list(source: LookupSource, query: Record<string, string>) {
      return call(LIST_ENDPOINT[source], async (): Promise<ServicePage<LookupRow>> => {
        const { payload } = await list(source, query);
        return { ...payload, records: payload.records.map((record) => readRow(source, record)) };
      });
    },

    /** The service's count for the filters: one row requested, `totalRecords` read. */
    count(source: LookupSource, query: Record<string, string>) {
      return call(LIST_ENDPOINT[source], async () => {
        const { payload } = await list(source, { ...query, page: "0", size: "1" });
        return payload.totalRecords;
      });
    },

    /**
     * `GET /reports/payment-requests/{publicId}` or `GET /reports/received-payments/{publicId}`,
     * with the envelope as received.
     */
    record(source: LookupSource, publicId: string) {
      return call(RECORD_ENDPOINT[source], async () => {
        const body = await client.request(
          {
            method: "GET",
            path: `${ROUTES[source].path}/${encodeURIComponent(publicId)}`,
            routeTemplate: ROUTES[source].record,
            token,
          },
          envelope(z.unknown())
        );
        return { row: readRow(source, body.payload), body };
      });
    },

    /**
     * `GET /reports/payment-request-charges`: one page of the fees priced on payment requests,
     * every merchant, with the amount totalled per currency over every matching row.
     */
    chargeReport(query: Record<string, string>): Promise<ServiceRead<ChargeReportPage>> {
      return read("GET /reports/payment-request-charges", async () => {
        const { payload } = await client.request(
          {
            method: "GET",
            path: "/reports/payment-request-charges",
            routeTemplate: "/reports/payment-request-charges",
            query,
            token,
          },
          envelope(chargeReportPageSchema)
        );
        return payload;
      });
    },

    /** Every fee plan, with its currency code from `/config/currencies`. */
    feePlans(): Promise<ServiceRead<{ plans: FeePlan[]; currenciesError: ServiceError | null }>> {
      return read("GET /config/fee-plans", async () => {
        const [plans, currencies] = await Promise.all([
          client.request(
            { method: "GET", path: "/config/fee-plans", routeTemplate: "/config/fee-plans", token },
            envelope(z.array(feePlanSchema))
          ),
          read("GET /config/currencies", () =>
            client.request(
              {
                method: "GET",
                path: "/config/currencies",
                routeTemplate: "/config/currencies",
                token,
              },
              envelope(z.array(currencySchema))
            )
          ),
        ]);
        // Without currencies the plans still show, with their currency id.
        const codes = new Map(
          currencies.ok ? currencies.data.payload.map((item) => [item.id, item.currencyCode]) : []
        );
        return {
          plans: plans.payload.map((plan) => ({
            ...plan,
            currencyCode: plan.currencyId === null ? null : (codes.get(plan.currencyId) ?? null),
          })),
          currenciesError: currencies.ok ? null : currencies.error,
        };
      });
    },

    /**
     * The read-only reference data: charge types, countries and currencies. Each read stands on
     * its own, so one failing endpoint never hides the others.
     */
    async configuration(): Promise<{
      chargeTypes: ServiceRead<ChargeType[]>;
      countries: ServiceRead<Country[]>;
      currencies: ServiceRead<Currency[]>;
    }> {
      const req = (path: ApiRouteTemplate) =>
        ({ method: "GET", path, routeTemplate: path, token }) as const;
      const [chargeTypes, countries, currencies] = await Promise.all([
        read(
          "GET /config/charge-types",
          async () =>
            (await client.request(req("/config/charge-types"), envelope(z.array(chargeTypeSchema))))
              .payload
        ),
        read(
          "GET /config/countries",
          async () =>
            (await client.request(req("/config/countries"), envelope(z.array(countrySchema))))
              .payload
        ),
        read(
          "GET /config/currencies",
          async () =>
            (await client.request(req("/config/currencies"), envelope(z.array(currencySchema))))
              .payload
        ),
      ]);
      return {
        chargeTypes: chargeTypes.ok
          ? {
              ok: true,
              data: chargeTypes.data.map((item) => ({
                ...item,
                name: item.name ?? null,
                category: item.category ?? null,
                ledgerAccountCode: item.ledgerAccountCode ?? null,
                calculationBase: item.calculationBase ?? null,
                baseChargeTypeId: item.baseChargeTypeId ?? null,
                mandatory: item.mandatory ?? false,
                sortOrder: item.sortOrder ?? null,
              })),
            }
          : chargeTypes,
        countries: countries.ok
          ? {
              ok: true,
              data: countries.data.map((item) => ({
                ...item,
                alpha3Code: item.alpha3Code ?? null,
                name: item.name ?? null,
                dialCode: item.dialCode ?? null,
                enabled: item.enabled ?? false,
              })),
            }
          : countries,
        currencies: currencies.ok
          ? {
              ok: true,
              data: currencies.data.map((item) => ({
                ...item,
                name: item.name ?? null,
                deleted: item.deleted ?? false,
              })),
            }
          : currencies,
      };
    },

    /** One plan and its bands. */
    feePlan(id: number): Promise<ServiceRead<{ plan: FeePlan; tiers: FeePlanTier[] }>> {
      return read(`GET /config/fee-plans/${id}`, async () => {
        const [plan, tiers, currencies] = await Promise.all([
          client.request(
            {
              method: "GET",
              path: `/config/fee-plans/${id}`,
              routeTemplate: "/config/fee-plans/:id",
              token,
            },
            envelope(feePlanSchema)
          ),
          client.request(
            {
              method: "GET",
              path: `/config/fee-plans/${id}/tiers`,
              routeTemplate: "/config/fee-plans/:id/tiers",
              token,
            },
            envelope(z.array(feePlanTierSchema))
          ),
          read("GET /config/currencies", () =>
            client.request(
              {
                method: "GET",
                path: "/config/currencies",
                routeTemplate: "/config/currencies",
                token,
              },
              envelope(z.array(currencySchema))
            )
          ),
        ]);
        const currency = currencies.ok
          ? currencies.data.payload.find((item) => item.id === plan.payload.currencyId)
          : undefined;
        return {
          plan: { ...plan.payload, currencyCode: currency?.currencyCode ?? null },
          tiers: tiers.payload,
        };
      });
    },
  };
}

export type LookupApi = ReturnType<typeof createLookupApi>;

/** The lookup api for the signed-in user. */
export const lookupApi = () => withSessionApi(createLookupApi);

/**
 * The lookup api's `/config/**` reads (fee plans, charge types, countries, currencies) against
 * either service: they share the routes and shapes.
 */
export const configLookupApi = (service: ConfigService) =>
  service === "payout" ? withPayoutServiceApi(createLookupApi) : withSessionApi(createLookupApi);
