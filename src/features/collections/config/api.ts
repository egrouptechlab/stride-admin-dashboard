import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { ApiTransportError } from "@/lib/api/live-transport";
import { withPayoutServiceApi } from "@/lib/api/payout-service";
import { withSessionApi } from "@/lib/api/session-api";
import { mapLimit, SERVICE_FAN_OUT } from "@/lib/limit";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { providerTariffSchema, type ProviderTariff } from "../../payouts/provider-tariffs";
import { envelope, read, type ServiceRead } from "../service/api";
import type { FeePlanTier } from "../service/model";
import { feePlanTierSchema } from "../service/schemas";
import type {
  ConfigService,
  ConfigMerchant,
  MerchantPage,
  MerchantQuery,
  MerchantService,
  PaybillLink,
  Paybill,
  PaymentProvider,
  ServiceCharge,
  WebhookEndpoint,
} from "./model";
import { MERCHANT_PAGE_SIZE } from "./model";
import {
  merchantPageSchema,
  merchantSchema,
  merchantServiceSchema,
  paybillLinkSchema,
  paybillSchema,
  paymentProviderSchema,
  savedSchema,
  serviceChargeSchema,
  webhookEndpointSchema,
} from "./schemas";

/*
 * collection-service's dashboard routes (`/config/**`), called directly with the dashboard key
 * (lib/api/collection-service-transport.ts). Reads return their data or what the service answered;
 * writes return the saved row's id or the service's refusal, with its field errors.
 */

/** What a write came back with. */
export type WriteResult =
  | { ok: true; id: number | null }
  | {
      ok: false;
      status: number | null;
      message: string;
      /** The service's own field names → its messages (Bean Validation errors). */
      fieldErrors: Record<string, string>;
      /** The service's own error code (the envelope's `errorCode`), when it sent one. */
      code?: string | null;
    };

/** The error envelope's `errors`: a map of field → message on a validation failure. */
function fieldErrorsOf(body: string | undefined): Record<string, string> {
  if (!body) return {};
  try {
    const errors = (JSON.parse(body) as { errors?: unknown }).errors;
    if (!errors || typeof errors !== "object" || Array.isArray(errors)) return {};
    return Object.fromEntries(
      Object.entries(errors).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string"
      )
    );
  } catch {
    return {};
  }
}

/** The error envelope's `errorCode`. */
function errorCodeOf(body: string | undefined): string | null {
  if (!body) return null;
  try {
    const code = (JSON.parse(body) as { errorCode?: unknown }).errorCode;
    return typeof code === "string" ? code : null;
  } catch {
    return null;
  }
}

export function createConfigApi(client: ApiClient, token: string) {
  const get = <T extends z.ZodType>(path: string, routeTemplate: ApiRouteTemplate, payload: T) =>
    client
      .request({ method: "GET", path, routeTemplate, token }, envelope(payload))
      .then((body) => (body as { payload: z.output<T> }).payload);

  async function write(
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    routeTemplate: ApiRouteTemplate,
    body?: Record<string, unknown>
  ): Promise<WriteResult> {
    try {
      const reply = await client.request(
        { method, path, routeTemplate, body, token },
        // A delete answers 204 with no body.
        method === "DELETE" ? z.unknown() : envelope(savedSchema)
      );
      const saved = (reply as { payload?: { id?: number } } | undefined)?.payload;
      return { ok: true, id: saved?.id ?? null };
    } catch (error) {
      const known = error instanceof ApiTransportError;
      return {
        ok: false,
        status: known ? (error.status ?? null) : null,
        message: error instanceof Error ? error.message : "The call failed",
        fieldErrors: known ? fieldErrorsOf(error.body) : {},
        code: known ? errorCodeOf(error.body) : null,
      };
    }
  }

  return {
    // ── Reads ──────────────────────────────────────────────────────────────────────────
    merchants(
      query: MerchantQuery,
      size = query.size ?? MERCHANT_PAGE_SIZE
    ): Promise<ServiceRead<MerchantPage>> {
      return read("GET /config/merchants", () =>
        client
          .request(
            {
              method: "GET",
              path: "/config/merchants",
              routeTemplate: "/config/merchants",
              query: {
                search: query.search || undefined,
                merchantCode: query.merchantCode || undefined,
                identityStatus: query.identityStatus || undefined,
                page: query.page - 1,
                size,
              },
              token,
            },
            envelope(merchantPageSchema)
          )
          .then((body) => body.payload)
      );
    },

    merchant(id: number): Promise<ServiceRead<ConfigMerchant>> {
      return read(`GET /config/merchants/${id}`, () =>
        get(`/config/merchants/${id}`, "/config/merchants/:id", merchantSchema)
      );
    },

    services(merchantId: number): Promise<ServiceRead<MerchantService[]>> {
      return read(`GET /config/merchants/${merchantId}/services`, () =>
        get(
          `/config/merchants/${merchantId}/services`,
          "/config/merchants/:id/services",
          z.array(merchantServiceSchema)
        )
      );
    },

    /** The charges in force now on one service (the service lists no past or future ones). */
    charges(serviceId: number): Promise<ServiceRead<ServiceCharge[]>> {
      return read(`GET /config/merchant-services/${serviceId}/charges`, () =>
        get(
          `/config/merchant-services/${serviceId}/charges`,
          "/config/merchant-services/:id/charges",
          z.array(serviceChargeSchema)
        )
      );
    },

    links(merchantId: number): Promise<ServiceRead<PaybillLink[]>> {
      return read(`GET /config/merchants/${merchantId}/collection-accounts`, () =>
        get(
          `/config/merchants/${merchantId}/collection-accounts`,
          "/config/merchants/:id/collection-accounts",
          z.array(paybillLinkSchema)
        )
      );
    },

    webhooks(merchantId: number): Promise<ServiceRead<WebhookEndpoint[]>> {
      return read(`GET /config/merchants/${merchantId}/webhook-endpoints`, () =>
        get(
          `/config/merchants/${merchantId}/webhook-endpoints`,
          "/config/merchants/:id/webhook-endpoints",
          z.array(webhookEndpointSchema)
        )
      );
    },

    paybills(): Promise<ServiceRead<Paybill[]>> {
      return read("GET /config/collection-accounts", () =>
        get("/config/collection-accounts", "/config/collection-accounts", z.array(paybillSchema))
      );
    },

    /** One plan's bands (`GET /config/fee-plans/{id}/tiers`). */
    tiers(feePlanId: number): Promise<ServiceRead<FeePlanTier[]>> {
      return read(`GET /config/fee-plans/${feePlanId}/tiers`, () =>
        get(
          `/config/fee-plans/${feePlanId}/tiers`,
          "/config/fee-plans/:id/tiers",
          z.array(feePlanTierSchema)
        )
      );
    },

    /** Every listed plan's bands, by plan id; a plan whose read fails maps to its error. */
    async bandsByPlan(
      feePlanIds: readonly number[]
    ): Promise<Map<number, ServiceRead<FeePlanTier[]>>> {
      const ids = [...new Set(feePlanIds)];
      const reads = await mapLimit(ids, SERVICE_FAN_OUT, (id) => this.tiers(id));
      return new Map(ids.map((id, index) => [id, reads[index]]));
    },

    providers(): Promise<ServiceRead<PaymentProvider[]>> {
      return read("GET /config/payment-providers", () =>
        get(
          "/config/payment-providers",
          "/config/payment-providers",
          z.array(paymentProviderSchema)
        )
      );
    },

    /** payout-service's provider tariffs: the provider fee each payout type adds, by dates. */
    providerTariffs(): Promise<ServiceRead<ProviderTariff[]>> {
      return read("GET /config/provider-tariffs", () =>
        get("/config/provider-tariffs", "/config/provider-tariffs", z.array(providerTariffSchema))
      );
    },

    // ── Merchants ──────────────────────────────────────────────────────────────────────
    updateMerchantSettings(
      id: number,
      body: { merchantCode: string; industryMcc: string; system?: boolean }
    ) {
      return write("PATCH", `/config/merchants/${id}`, "/config/merchants/:id", body);
    },
    createService(
      merchantId: number,
      body: { serviceCode: string; notifyCustomer: boolean; minAmount: string; maxAmount: string }
    ) {
      return write(
        "POST",
        `/config/merchants/${merchantId}/services`,
        "/config/merchants/:id/services",
        body
      );
    },
    updateService(
      merchantId: number,
      serviceId: number,
      body: {
        notifyCustomer: boolean;
        minAmount: string;
        maxAmount: string;
        status: string;
        statusDescription: string | null;
      }
    ) {
      return write(
        "PATCH",
        `/config/merchants/${merchantId}/services/${serviceId}`,
        "/config/merchants/:id/services/:serviceId",
        body
      );
    },
    assignCharge(
      serviceId: number,
      body: {
        chargeTypeId: number;
        feePlanId: number;
        paidBy: string;
        payeeRef: string | null;
        effectiveFrom: string;
        effectiveTo: string | null;
      }
    ) {
      return write(
        "POST",
        `/config/merchant-services/${serviceId}/charges`,
        "/config/merchant-services/:id/charges",
        body
      );
    },
    linkPaybill(merchantId: number, collectionAccountId: number) {
      return write(
        "POST",
        `/config/merchants/${merchantId}/collection-accounts`,
        "/config/merchants/:id/collection-accounts",
        { collectionAccountId }
      );
    },
    setLinkStatus(
      merchantId: number,
      linkId: number,
      body: { status: string; statusDescription: string | null }
    ) {
      return write(
        "PATCH",
        `/config/merchants/${merchantId}/collection-accounts/${linkId}`,
        "/config/merchants/:id/collection-accounts/:linkId",
        body
      );
    },
    createWebhook(
      merchantId: number,
      body: { eventGroup: string; url: string; signingSecretRef?: string }
    ) {
      return write(
        "POST",
        `/config/merchants/${merchantId}/webhook-endpoints`,
        "/config/merchants/:id/webhook-endpoints",
        body
      );
    },
    updateWebhook(
      merchantId: number,
      endpointId: number,
      body: { url: string; status: string; signingSecretRef?: string }
    ) {
      return write(
        "PATCH",
        `/config/merchants/${merchantId}/webhook-endpoints/${endpointId}`,
        "/config/merchants/:id/webhook-endpoints/:endpointId",
        body
      );
    },

    // ── Charge types, fee plans and bands ──────────────────────────────────────────────
    createChargeType(body: Record<string, unknown>) {
      return write("POST", "/config/charge-types", "/config/charge-types", body);
    },
    updateChargeType(id: number, body: Record<string, unknown>) {
      return write("PATCH", `/config/charge-types/${id}`, "/config/charge-types/:id", body);
    },
    createFeePlan(body: { code: string; name: string; currencyId: number }) {
      return write("POST", "/config/fee-plans", "/config/fee-plans", body);
    },
    updateFeePlan(
      id: number,
      body: { name: string; currencyId: number; status: string; statusDescription: string | null }
    ) {
      return write("PATCH", `/config/fee-plans/${id}`, "/config/fee-plans/:id", body);
    },
    saveTier(feePlanId: number, tierId: number | undefined, body: Record<string, unknown>) {
      return tierId === undefined
        ? write("POST", `/config/fee-plans/${feePlanId}/tiers`, "/config/fee-plans/:id/tiers", body)
        : write(
            "PATCH",
            `/config/fee-plans/${feePlanId}/tiers/${tierId}`,
            "/config/fee-plans/:id/tiers/:tierId",
            body
          );
    },
    deleteTier(feePlanId: number, tierId: number) {
      return write(
        "DELETE",
        `/config/fee-plans/${feePlanId}/tiers/${tierId}`,
        "/config/fee-plans/:id/tiers/:tierId"
      );
    },

    // ── Provider tariffs (payout-service) ──────────────────────────────────────────────
    createProviderTariff(body: {
      paymentProviderId: number;
      payoutType: string;
      chargeTypeId: number;
      feePlanId: number;
      effectiveFrom: string;
      effectiveTo?: string;
    }) {
      return write("POST", "/config/provider-tariffs", "/config/provider-tariffs", body);
    },
    updateProviderTariff(
      id: number,
      body: {
        chargeTypeId: number;
        feePlanId: number;
        effectiveFrom: string;
        effectiveTo: string | null;
      }
    ) {
      return write("PATCH", `/config/provider-tariffs/${id}`, "/config/provider-tariffs/:id", body);
    },
    deactivateProviderTariff(id: number) {
      return write(
        "POST",
        `/config/provider-tariffs/${id}/deactivate`,
        "/config/provider-tariffs/:id/deactivate"
      );
    },

    // ── Paybills, countries and currencies ─────────────────────────────────────────────
    createPaybill(body: {
      paymentProviderId: number;
      accountType: string;
      shortcode: string;
      name: string;
      currencyId: number;
    }) {
      return write("POST", "/config/collection-accounts", "/config/collection-accounts", body);
    },
    updatePaybill(
      id: number,
      body: { name: string; status: string; statusDescription: string | null }
    ) {
      return write(
        "PATCH",
        `/config/collection-accounts/${id}`,
        "/config/collection-accounts/:id",
        body
      );
    },
    setCountryEnabled(id: number, enabled: boolean) {
      return write("PATCH", `/config/countries/${id}`, "/config/countries/:id", { enabled });
    },
    setCurrencyDeleted(id: number, deleted: boolean) {
      return write("PATCH", `/config/currencies/${id}`, "/config/currencies/:id", { deleted });
    },
  };
}

export type ConfigApi = ReturnType<typeof createConfigApi>;

/** The configuration api for the signed-in user: collection-service's, or payout-service's. */
export const configApi = (service: ConfigService = "collection") =>
  service === "payout" ? withPayoutServiceApi(createConfigApi) : withSessionApi(createConfigApi);
