import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema } from "@/lib/api/contracts";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { withSessionApi } from "@/lib/api/session-api";
import type {
  AccessList,
  ApiClientView,
  CollectionSetup,
  FeeWindowView,
  MerchantUserView,
  PayoutSetup,
} from "./setup-model";

// Typed client for collection and payout setup, merchant users and API keys
// (contract → Onboarding setup and access).

const nullable = z.string().nullable();
/** Money stays a whole-unit string; a number from the wire is refused rather than rounded. */
const amount = z.string().regex(/^\d+(\.0{1,2})?$/);
const whole = (value: string) => value.replace(/\.0+$/, "");

const windowSchema = z.object({
  id: z.number(),
  destination_type: nullable.optional(),
  fee_plan_id: z.number(),
  fee_plan_code: nullable,
  fee_plan_name: nullable,
  fee_paid_by_customer: z.boolean().optional(),
  effective_from: z.string(),
  effective_to: nullable,
  updated_at: z.string(),
});
const planOption = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  currency: z.string(),
});
const identity = {
  trading_name: z.string(),
  country_code: z.string(),
  identity_status: z.string(),
};

const collectionSchema = z.union([
  z.object({
    synced: z.literal(true),
    ...identity,
    merchant_code: nullable,
    industry_mcc: nullable,
    collection_webhook_url: nullable,
    updated_at: z.string(),
    services: z.array(
      z.object({
        id: z.number(),
        service_code: z.string(),
        currency: z.string(),
        is_default: z.boolean(),
        notify_customer: z.boolean(),
        allows_reversal: z.boolean(),
        allows_partial_payment: z.boolean(),
        allows_overpayment: z.boolean(),
        min_amount: amount,
        max_amount: amount,
        status: z.string(),
        status_description: nullable,
        updated_at: z.string(),
        fee_plans: z.array(windowSchema),
      })
    ),
    paybills: z.array(
      z.object({
        id: z.number(),
        collection_account_id: z.number(),
        shortcode: z.string(),
        name: z.string(),
        provider: z.string(),
        accept_merchant_prefix: z.boolean(),
        accept_generated_ref: z.boolean(),
        status: z.string(),
        updated_at: z.string(),
      })
    ),
    live: z.boolean(),
    options: z.object({
      currencies: z.array(z.string()),
      paybills: z.array(
        z.object({
          id: z.number(),
          shortcode: z.string(),
          name: z.string(),
          provider: z.string(),
          currency: z.string(),
        })
      ),
      fee_plans: z.array(planOption),
    }),
  }),
  z.object({ synced: z.literal(false) }),
]);

const accountSchema = z.object({
  id: z.string(),
  destination_type: z.string(),
  country_code: z.string(),
  display_name: z.string(),
  bank_code: nullable,
  bank_name: nullable,
  mobile_provider: nullable,
  destination_masked: z.string(),
  verified_name: nullable,
  verification_status: z.string(),
  verified_at: nullable,
  is_settlement_account: z.boolean(),
  status: z.string(),
  updated_at: z.string(),
  last_enquiry: z
    .object({
      result: z.string(),
      returned_name: nullable,
      match_score: z.number().nullable(),
      requested_at: z.string(),
    })
    .nullable(),
});

const payoutSchema = z.union([
  z.object({
    synced: z.literal(true),
    ...identity,
    currency: z.string(),
    payouts_enabled: z.boolean(),
    auto_approve_staff_payouts: z.boolean(),
    approval_required: z.boolean(),
    approval_threshold: amount.nullable(),
    per_payout_limit: amount,
    daily_limit: amount,
    payout_webhook_url: nullable,
    webhook_retry_policy_id: z.number(),
    updated_at: z.string(),
    fee_plans: z.array(windowSchema),
    settlement_accounts: z.array(accountSchema),
    live: z.boolean(),
    options: z.object({
      retry_policies: z.array(
        z.object({ id: z.number(), code: z.string(), max_attempts: z.number() })
      ),
      fee_plans: z.array(planOption),
      destination_types: z.array(z.string()),
      banks: z.array(z.object({ code: z.string(), name: z.string(), country_code: z.string() })),
      mobile_providers: z.array(
        z.object({ code: z.string(), name: z.string(), country_code: z.string() })
      ),
    }),
  }),
  z.object({ synced: z.literal(false) }),
]);

const roleSchema = z.object({ code: z.string(), name: z.string(), description: nullable });
const usersSchema = z.object({
  items: z.array(
    z.object({
      id: z.number(),
      user_account_id: z.number(),
      username: z.string().nullable().optional(),
      first_name: z.string(),
      middle_name: nullable,
      last_name: z.string(),
      email: nullable,
      phone_number: nullable,
      job_title: nullable,
      status: z.string(),
      status_description: nullable,
      account_status: z.string(),
      account_status_description: nullable.optional(),
      locked: z.boolean(),
      password_change_required: z.boolean(),
      owner: z.boolean(),
      roles: z.array(z.string()),
      permissions: z.array(z.string()).optional(),
      invited_by: z
        .object({ id: z.number(), name: z.string(), at: z.string() })
        .nullable()
        .optional(),
      created_by: z
        .object({ id: z.number(), name: z.string(), at: z.string() })
        .nullable()
        .optional(),
      created_at: z.string(),
      updated_at: z.string(),
    })
  ),
  roles: z.array(roleSchema),
  totalItems: z.number().optional(),
});

const clientSchema = z.object({
  id: z.number(),
  name: z.string(),
  environment: z.string(),
  client_key: z.string(),
  allowed_ips: z.array(z.string()).optional(),
  access_token_ttl_seconds: z.number(),
  roles: z.array(z.string()),
  status: z.string(),
  status_description: nullable,
  previous_secret_expires_at: nullable,
  last_used_at: nullable,
  created_at: z.string(),
  updated_at: z.string(),
});
const clientsSchema = z.object({
  items: z.array(clientSchema),
  roles: z.array(roleSchema),
  totalItems: z.number().optional(),
});
/**
 * Identity pages these lists (25 by default). The tabs show them whole, so they ask for its
 * largest page; `total` says when a merchant has more than one page holds.
 */
const ACCESS_LIST = { page: 1, pageSize: 100 } as const;
/** What creating or rotating a key returns: the secret, once (null on a replay). */
export const secretReplySchema = z.object({
  client: clientSchema,
  client_secret: z.string().nullable(),
});

const toWindow = (row: z.infer<typeof windowSchema>): FeeWindowView => ({
  id: row.id,
  destinationType: row.destination_type ?? null,
  feePlanId: row.fee_plan_id,
  feePlanCode: row.fee_plan_code,
  feePlanName: row.fee_plan_name,
  feePaidByCustomer: row.fee_paid_by_customer ?? false,
  effectiveFrom: row.effective_from,
  effectiveTo: row.effective_to,
  updatedAt: row.updated_at,
});

export const toApiClient = (row: z.infer<typeof clientSchema>): ApiClientView => ({
  id: row.id,
  name: row.name,
  environment: row.environment,
  clientKey: row.client_key,
  allowedIps: row.allowed_ips ?? [],
  tokenTtlSeconds: row.access_token_ttl_seconds,
  roles: row.roles,
  status: row.status,
  statusDescription: row.status_description,
  previousSecretExpiresAt: row.previous_secret_expires_at,
  lastUsedAt: row.last_used_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const writeSchema = createEnvelopeSchema(z.unknown());
export type SetupWriteReply = z.infer<typeof writeSchema>;
type Body = Record<string, unknown>;

export function createMerchantSetupApi(client: ApiClient, token: string) {
  const get = async <T extends z.ZodType>(
    path: string,
    routeTemplate: ApiRouteTemplate,
    schema: T,
    query?: Record<string, string | number>
  ): Promise<z.infer<T> | null> => {
    const reply = await client.request(
      { method: "GET", path, routeTemplate, token, query },
      createEnvelopeSchema(z.union([schema, z.null()]))
    );
    const data = (reply as unknown as { data: unknown }).data;
    if (reply.resultCode === 404) return null;
    if (!reply.success || !data) throw new Error(reply.message);
    return data as z.infer<T>;
  };
  const write = (
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    routeTemplate: ApiRouteTemplate,
    idempotencyKey: string,
    body?: Body
  ) => client.request({ method, path, routeTemplate, token, body, idempotencyKey }, writeSchema);
  const at = (id: number) => `/merchants/${id}`;

  return {
    async collection(id: number): Promise<CollectionSetup | null> {
      const row = await get(`${at(id)}/collection`, "/merchants/:id/collection", collectionSchema);
      if (!row) return null;
      if (!row.synced) return { synced: false };
      return {
        synced: true,
        tradingName: row.trading_name,
        countryCode: row.country_code,
        identityStatus: row.identity_status,
        merchantCode: row.merchant_code,
        industryMcc: row.industry_mcc,
        webhookUrl: row.collection_webhook_url,
        updatedAt: row.updated_at,
        services: row.services.map((service) => ({
          id: service.id,
          serviceCode: service.service_code,
          currency: service.currency,
          isDefault: service.is_default,
          notifyCustomer: service.notify_customer,
          allowsReversal: service.allows_reversal,
          allowsPartialPayment: service.allows_partial_payment,
          allowsOverpayment: service.allows_overpayment,
          minAmount: whole(service.min_amount),
          maxAmount: whole(service.max_amount),
          status: service.status,
          statusDescription: service.status_description,
          updatedAt: service.updated_at,
          feePlans: service.fee_plans.map(toWindow),
        })),
        paybills: row.paybills.map((link) => ({
          id: link.id,
          collectionAccountId: link.collection_account_id,
          shortcode: link.shortcode,
          name: link.name,
          provider: link.provider,
          acceptMerchantPrefix: link.accept_merchant_prefix,
          acceptGeneratedRef: link.accept_generated_ref,
          status: link.status,
          updatedAt: link.updated_at,
        })),
        live: row.live,
        options: {
          currencies: row.options.currencies,
          paybills: row.options.paybills,
          feePlans: row.options.fee_plans,
        },
      };
    },
    async payout(id: number): Promise<PayoutSetup | null> {
      const row = await get(`${at(id)}/payout`, "/merchants/:id/payout", payoutSchema);
      if (!row) return null;
      if (!row.synced) return { synced: false };
      return {
        synced: true,
        tradingName: row.trading_name,
        countryCode: row.country_code,
        identityStatus: row.identity_status,
        currency: row.currency,
        payoutsEnabled: row.payouts_enabled,
        autoApproveStaffPayouts: row.auto_approve_staff_payouts,
        approvalRequired: row.approval_required,
        approvalThreshold: row.approval_threshold === null ? null : whole(row.approval_threshold),
        perPayoutLimit: whole(row.per_payout_limit),
        dailyLimit: whole(row.daily_limit),
        webhookUrl: row.payout_webhook_url,
        retryPolicyId: row.webhook_retry_policy_id,
        updatedAt: row.updated_at,
        feePlans: row.fee_plans.map(toWindow),
        settlementAccounts: row.settlement_accounts.map((account) => ({
          id: account.id,
          destinationType: account.destination_type,
          countryCode: account.country_code,
          displayName: account.display_name,
          bankCode: account.bank_code,
          bankName: account.bank_name,
          mobileProvider: account.mobile_provider,
          destinationMasked: account.destination_masked,
          verifiedName: account.verified_name,
          verificationStatus: account.verification_status,
          verifiedAt: account.verified_at,
          isSettlementAccount: account.is_settlement_account,
          status: account.status,
          updatedAt: account.updated_at,
          lastEnquiry: account.last_enquiry
            ? {
                result: account.last_enquiry.result,
                returnedName: account.last_enquiry.returned_name,
                matchScore: account.last_enquiry.match_score,
                requestedAt: account.last_enquiry.requested_at,
              }
            : null,
        })),
        live: row.live,
        options: {
          retryPolicies: row.options.retry_policies.map((policy) => ({
            id: policy.id,
            code: policy.code,
            maxAttempts: policy.max_attempts,
          })),
          feePlans: row.options.fee_plans,
          destinationTypes: row.options.destination_types,
          banks: row.options.banks.map((bank) => ({
            code: bank.code,
            name: bank.name,
            countryCode: bank.country_code,
          })),
          mobileProviders: row.options.mobile_providers.map((provider) => ({
            code: provider.code,
            name: provider.name,
            countryCode: provider.country_code,
          })),
        },
      };
    },
    async users(id: number): Promise<AccessList<MerchantUserView> | null> {
      const row = await get(`${at(id)}/users`, "/merchants/:id/users", usersSchema, ACCESS_LIST);
      if (!row) return null;
      return {
        roles: row.roles,
        total: row.totalItems ?? row.items.length,
        items: row.items.map((user) => ({
          id: user.id,
          userAccountId: user.user_account_id,
          username: user.username ?? null,
          name: [user.first_name, user.middle_name, user.last_name].filter(Boolean).join(" "),
          email: user.email,
          phone: user.phone_number,
          jobTitle: user.job_title,
          status: user.status,
          statusDescription: user.status_description,
          accountStatus: user.account_status,
          accountStatusDescription: user.account_status_description ?? null,
          locked: user.locked,
          passwordChangeRequired: user.password_change_required,
          owner: user.owner,
          roles: user.roles,
          permissions: user.permissions ?? [],
          createdBy: user.created_by ?? user.invited_by ?? null,
          createdAt: user.created_at,
          updatedAt: user.updated_at,
        })),
      };
    },
    async apiClients(id: number): Promise<AccessList<ApiClientView> | null> {
      const row = await get(
        `${at(id)}/api-clients`,
        "/merchants/:id/api-clients",
        clientsSchema,
        ACCESS_LIST
      );
      if (!row) return null;
      return {
        roles: row.roles,
        total: row.totalItems ?? row.items.length,
        items: row.items.map(toApiClient),
      };
    },

    saveCollection: (id: number, body: Body, key: string) =>
      write("PATCH", `${at(id)}/collection`, "/merchants/:id/collection", key, body),
    addService: (id: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/collection/services`,
        "/merchants/:id/collection/services",
        key,
        body
      ),
    updateService: (id: number, serviceId: number, body: Body, key: string) =>
      write(
        "PATCH",
        `${at(id)}/collection/services/${serviceId}`,
        "/merchants/:id/collection/services/:serviceId",
        key,
        body
      ),
    addCollectionFeePlan: (id: number, serviceId: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/collection/services/${serviceId}/fee-plans`,
        "/merchants/:id/collection/services/:serviceId/fee-plans",
        key,
        body
      ),
    endCollectionFeePlan: (
      id: number,
      serviceId: number,
      assignmentId: number,
      body: Body,
      key: string
    ) =>
      write(
        "PATCH",
        `${at(id)}/collection/services/${serviceId}/fee-plans/${assignmentId}`,
        "/merchants/:id/collection/services/:serviceId/fee-plans/:assignmentId",
        key,
        body
      ),
    linkPaybill: (id: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/collection/paybills`,
        "/merchants/:id/collection/paybills",
        key,
        body
      ),
    updatePaybill: (id: number, linkId: number, body: Body, key: string) =>
      write(
        "PATCH",
        `${at(id)}/collection/paybills/${linkId}`,
        "/merchants/:id/collection/paybills/:linkId",
        key,
        body
      ),
    savePayout: (id: number, body: Body, key: string) =>
      write("PATCH", `${at(id)}/payout`, "/merchants/:id/payout", key, body),
    addPayoutFeePlan: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/payout/fee-plans`, "/merchants/:id/payout/fee-plans", key, body),
    endPayoutFeePlan: (id: number, assignmentId: number, body: Body, key: string) =>
      write(
        "PATCH",
        `${at(id)}/payout/fee-plans/${assignmentId}`,
        "/merchants/:id/payout/fee-plans/:assignmentId",
        key,
        body
      ),
    addSettlementAccount: (id: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/payout/settlement-accounts`,
        "/merchants/:id/payout/settlement-accounts",
        key,
        body
      ),
    nameEnquiry: (id: number, beneficiaryId: string, key: string) =>
      write(
        "POST",
        `${at(id)}/payout/settlement-accounts/${encodeURIComponent(beneficiaryId)}/name-enquiry`,
        "/merchants/:id/payout/settlement-accounts/:beneficiaryId/name-enquiry",
        key
      ),
    designateSettlement: (id: number, beneficiaryId: string, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/payout/settlement-accounts/${encodeURIComponent(beneficiaryId)}/designate`,
        "/merchants/:id/payout/settlement-accounts/:beneficiaryId/designate",
        key,
        body
      ),
    switchPayouts: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/payout/enabled`, "/merchants/:id/payout/enabled", key, body),
    switchAutoApproval: (id: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/payout/auto-approval`,
        "/merchants/:id/payout/auto-approval",
        key,
        body
      ),
    createUser: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/users`, "/merchants/:id/users", key, body),
    updateUser: (id: number, userId: number, body: Body, key: string) =>
      write("PATCH", `${at(id)}/users/${userId}`, "/merchants/:id/users/:userId", key, body),
    userStatus: (id: number, userId: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/users/${userId}/status`,
        "/merchants/:id/users/:userId/status",
        key,
        body
      ),
    removeUser: (id: number, userId: number, key: string) =>
      write("DELETE", `${at(id)}/users/${userId}`, "/merchants/:id/users/:userId", key),
    unlockUser: (id: number, userId: number, key: string) =>
      write("POST", `${at(id)}/users/${userId}/unlock`, "/merchants/:id/users/:userId/unlock", key),
    resendCredentials: (id: number, userId: number, key: string) =>
      write(
        "POST",
        `${at(id)}/users/${userId}/resend-credentials`,
        "/merchants/:id/users/:userId/resend-credentials",
        key
      ),
    forcePasswordChange: (id: number, userId: number, key: string) =>
      write(
        "POST",
        `${at(id)}/users/${userId}/password-change`,
        "/merchants/:id/users/:userId/password-change",
        key
      ),
    createApiClient: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/api-clients`, "/merchants/:id/api-clients", key, body),
    updateApiClient: (id: number, clientId: number, body: Body, key: string) =>
      write(
        "PATCH",
        `${at(id)}/api-clients/${clientId}`,
        "/merchants/:id/api-clients/:clientId",
        key,
        body
      ),
    rotateApiClient: (id: number, clientId: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/api-clients/${clientId}/rotate`,
        "/merchants/:id/api-clients/:clientId/rotate",
        key,
        body
      ),
    apiClientStatus: (id: number, clientId: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/api-clients/${clientId}/status`,
        "/merchants/:id/api-clients/:clientId/status",
        key,
        body
      ),
  };
}

/** Bound to the signed-in user, for pages. */
export const merchantSetupApi = {
  collection: async (id: number) => (await withSessionApi(createMerchantSetupApi)).collection(id),
  payout: async (id: number) => (await withSessionApi(createMerchantSetupApi)).payout(id),
  users: async (id: number) => (await withSessionApi(createMerchantSetupApi)).users(id),
  apiClients: async (id: number) => (await withSessionApi(createMerchantSetupApi)).apiClients(id),
};
