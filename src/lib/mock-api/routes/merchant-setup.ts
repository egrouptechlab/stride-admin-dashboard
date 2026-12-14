import { z } from "zod";
import { PERMISSIONS as P } from "../../auth/catalog";
import { parseWholeAmount } from "../../money";
import { toE164Digits } from "../../phone";
import { type MockContext } from "../context";
import { envelope, invalid, isCurrentVersion, nowIso, refused, type FieldProblem } from "../core";
import { effectiveStatus, featureRows, isFeatureLive, isSynced } from "../merchant-state";
import { MERCHANT_OPTIONS, audit, nextId, problems, reason } from "./merchant-common";
import {
  isHttpsUrl,
  isMcc,
  isMerchantCode,
  isServiceCode,
  windowsOverlap,
} from "@/features/merchants/rules";
import { type ApiEnvelope } from "@/types/api";
import type {
  BeneficiaryRow,
  CollectionMerchant,
  FeePlanWindow,
  MerchantService,
  Organisation,
  PayoutMerchant,
} from "@/types/db";

// Collection and payout setup (spec ONB-07, ONB-08; contract → Onboarding setup and access).
// Each service keeps its own settings; the fields copied from identity are joined in read-only.

type Once = (write: () => ApiEnvelope<unknown>) => ApiEnvelope<unknown>;
type Can = (code: string) => boolean;

export const CURRENCIES = ["KES", "UGX", "TZS", "RWF"] as const;
const COUNTRY_CURRENCY: Record<string, string> = { KE: "KES", UG: "UGX", TZ: "TZS", RW: "RWF" };
export const DESTINATION_TYPES = [
  "MOBILE_MONEY",
  "BANK_ACCOUNT",
  "PESALINK_PHONE",
  "TILL",
  "PAYBILL",
] as const;
export const BANKS = [
  { code: "01", name: "KCB Bank", country_code: "KE" },
  { code: "11", name: "Co-operative Bank", country_code: "KE" },
  { code: "68", name: "Equity Bank", country_code: "KE" },
];
export const MOBILE_PROVIDERS = [
  { code: "SAFKE", name: "M-Pesa", country_code: "KE" },
  { code: "AIRTELKE", name: "Airtel Money", country_code: "KE" },
];

const notSynced = (service: string) =>
  refused(
    422,
    "SERVICE_NOT_SYNCED",
    `The ${service} service hasn't picked up this merchant yet. Switch the feature on and wait for sync.`
  );
const stale = (fresh: unknown) => envelope(409, fresh, undefined, { errorCode: "STALE_VERSION" });
const iso = z.iso.datetime({ offset: true });

/** The feature's row once its service has the merchant (identity_synced_at), else undefined. */
function syncedFeature(ctx: MockContext, organisation: Organisation, code: string) {
  const row = featureRows(ctx.store, organisation.id).find((item) => item.product_code === code);
  return row && isSynced(row) ? row : undefined;
}

// ---------- Collection (ONB-07) ----------

function collectionMerchant(ctx: MockContext, organisation: Organisation) {
  if (!syncedFeature(ctx, organisation, "PSP_COLLECTION")) return undefined;
  const { store } = ctx;
  let row = store.collection_merchant.find((item) => item.organisation_id === organisation.id);
  if (!row) {
    // The service creates the merchant row when it consumes identity's event.
    const now = nowIso();
    row = {
      organisation_id: organisation.id,
      merchant_code: null,
      industry_mcc: null,
      collection_webhook_url: null,
      created_at: now,
      updated_at: now,
    };
    store.collection_merchant.push(row);
  }
  return row;
}

const servicesOf = (ctx: MockContext, organisationId: number) =>
  ctx.store.merchant_service.filter(
    (row) => row.organisation_id === organisationId && !row.is_deleted
  );
const windowsOf = (ctx: MockContext, filter: (row: FeePlanWindow) => boolean) =>
  ctx.store.fee_plan_window
    .filter((row) => !row.is_deleted && filter(row))
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from));

function windowView(ctx: MockContext, row: FeePlanWindow) {
  const plan = ctx.store.fee_plan.find((item) => item.id === row.fee_plan_id);
  return {
    id: row.id,
    ...(row.service === "PAYOUT" ? { destination_type: row.destination_type } : {}),
    fee_plan_id: row.fee_plan_id,
    fee_plan_code: plan?.code ?? null,
    fee_plan_name: plan?.name ?? null,
    ...(row.service === "COLLECTION" ? { fee_paid_by_customer: row.fee_paid_by_customer } : {}),
    effective_from: row.effective_from,
    effective_to: row.effective_to,
    updated_at: row.updated_at,
  };
}

function collectionView(ctx: MockContext, organisation: Organisation) {
  const merchant = collectionMerchant(ctx, organisation);
  if (!merchant) return { synced: false };
  const { store } = ctx;
  const feature = syncedFeature(ctx, organisation, "PSP_COLLECTION")!;
  return {
    synced: true,
    trading_name: organisation.trading_name,
    country_code: organisation.country_code,
    identity_status: effectiveStatus(store, organisation),
    merchant_code: merchant.merchant_code,
    industry_mcc: merchant.industry_mcc,
    collection_webhook_url: merchant.collection_webhook_url,
    updated_at: merchant.updated_at,
    services: servicesOf(ctx, organisation.id).map((service) => ({
      id: service.id,
      service_code: service.service_code,
      currency: service.currency,
      is_default: service.is_default,
      notify_customer: service.notify_customer,
      allows_reversal: service.allows_reversal,
      allows_partial_payment: service.allows_partial_payment,
      allows_overpayment: service.allows_overpayment,
      min_amount: service.min_amount,
      max_amount: service.max_amount,
      status: service.status,
      status_description: service.status_description,
      updated_at: service.updated_at,
      fee_plans: windowsOf(
        ctx,
        (row) => row.service === "COLLECTION" && row.merchant_service_id === service.id
      ).map((row) => windowView(ctx, row)),
    })),
    paybills: store.merchant_collection_account
      .filter((link) => link.organisation_id === organisation.id && !link.is_deleted)
      .map((link) => {
        const account = store.collection_account.find(
          (item) => item.id === link.collection_account_id
        )!;
        return {
          id: link.id,
          collection_account_id: account.id,
          shortcode: account.shortcode,
          name: account.name,
          provider: account.provider,
          accept_merchant_prefix: link.accept_merchant_prefix,
          accept_generated_ref: link.accept_generated_ref,
          status: link.status,
          updated_at: link.updated_at,
        };
      }),
    live: isFeatureLive(store, organisation, feature),
    options: {
      currencies: CURRENCIES,
      paybills: store.collection_account
        .filter((account) => account.status === "ACTIVE")
        .map(({ id, shortcode, name, provider, currency }) => ({
          id,
          shortcode,
          name,
          provider,
          currency,
        })),
      fee_plans: store.fee_plan
        .filter((plan) => plan.service === "COLLECTION" && plan.status === "ACTIVE")
        .map(({ id, code, name, currency }) => ({ id, code, name, currency })),
    },
  };
}

const collectionInput = z.strictObject({
  merchant_code: z.string().trim(),
  industry_mcc: z.string().trim(),
  collection_webhook_url: z.string().trim().nullish(),
  updated_at: z.string(),
});

function saveCollection(
  ctx: MockContext,
  organisation: Organisation,
  merchant: CollectionMerchant
): ApiEnvelope<unknown> {
  const parsed = collectionInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  if (!isCurrentVersion(input.updated_at, merchant.updated_at))
    return stale(collectionView(ctx, organisation));
  const errors: FieldProblem[] = [];
  if (!isMerchantCode(input.merchant_code))
    errors.push({
      field: "merchant_code",
      message: "3 to 8 capital letters and digits, starting with a letter",
    });
  if (!isMcc(input.industry_mcc))
    errors.push({ field: "industry_mcc", message: "Four digits, e.g. 5411" });
  const webhook = input.collection_webhook_url || null;
  if (webhook && !isHttpsUrl(webhook))
    errors.push({ field: "collection_webhook_url", message: "Start with https://" });
  if (errors.length) return invalid(errors);
  const taken = ctx.store.collection_merchant.some(
    (row) => row.organisation_id !== organisation.id && row.merchant_code === input.merchant_code
  );
  if (taken)
    return invalid(
      [{ field: "merchant_code", message: "Another merchant uses this code" }],
      "DUPLICATE"
    );
  const old = {
    merchant_code: merchant.merchant_code,
    industry_mcc: merchant.industry_mcc,
    collection_webhook_url: merchant.collection_webhook_url,
  };
  Object.assign(merchant, {
    merchant_code: input.merchant_code,
    industry_mcc: input.industry_mcc,
    collection_webhook_url: webhook,
    updated_at: nowIso(),
  });
  audit(
    ctx,
    organisation.id,
    "COLLECTION_SETTINGS_CHANGED",
    {
      merchant_code: merchant.merchant_code,
      industry_mcc: merchant.industry_mcc,
      collection_webhook_url: webhook,
    },
    old
  );
  return envelope(200, collectionView(ctx, organisation), "Collection settings saved");
}

const flags = {
  is_default: z.boolean(),
  notify_customer: z.boolean(),
  allows_reversal: z.boolean(),
  allows_partial_payment: z.boolean(),
  allows_overpayment: z.boolean(),
  min_amount: z.string(),
  max_amount: z.string(),
};
const serviceInput = z.strictObject({
  service_code: z.string().trim(),
  currency: z.string(),
  ...flags,
});
const serviceUpdate = z.strictObject({
  currency: z.string(),
  ...flags,
  status: z.enum(["ACTIVE", "DISABLED"]),
  updated_at: z.string(),
});

/** The field problems of a service's currency, limits and default flag. */
function serviceProblems(
  ctx: MockContext,
  organisationId: number,
  input: { currency: string; min_amount: string; max_amount: string; is_default: boolean },
  active: boolean,
  self?: MerchantService
) {
  const errors: FieldProblem[] = [];
  if (!(CURRENCIES as readonly string[]).includes(input.currency))
    errors.push({ field: "currency", message: "Choose a currency from the list" });
  const min = parseWholeAmount(input.min_amount, { min: BigInt(1) });
  const max = parseWholeAmount(input.max_amount, { min: BigInt(1) });
  if (min === null) errors.push({ field: "min_amount", message: "A whole amount of at least 1" });
  if (max === null) errors.push({ field: "max_amount", message: "A whole amount of at least 1" });
  else if (min !== null && BigInt(max) < BigInt(min))
    errors.push({ field: "max_amount", message: "At least the minimum" });
  if (input.is_default && active) {
    const other = servicesOf(ctx, organisationId).find(
      (row) => row.is_default && row.status === "ACTIVE" && row.id !== self?.id
    );
    if (other)
      errors.push({
        field: "is_default",
        message: `${other.service_code} is already the default; make it not the default first`,
      });
  }
  return { errors, min, max };
}

function addService(ctx: MockContext, organisation: Organisation): ApiEnvelope<unknown> {
  const parsed = serviceInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const { errors, min, max } = serviceProblems(ctx, organisation.id, input, true);
  if (!isServiceCode(input.service_code))
    errors.unshift({
      field: "service_code",
      message: "3 to 40 capital letters, digits and underscores",
    });
  if (errors.length) return invalid(errors);
  if (servicesOf(ctx, organisation.id).some((row) => row.service_code === input.service_code))
    return invalid(
      [{ field: "service_code", message: "This merchant already has a service with this code" }],
      "DUPLICATE"
    );
  const now = nowIso();
  const service: MerchantService = {
    id: nextId(ctx.store.merchant_service),
    organisation_id: organisation.id,
    service_code: input.service_code,
    currency: input.currency,
    is_default: input.is_default,
    notify_customer: input.notify_customer,
    allows_reversal: input.allows_reversal,
    allows_partial_payment: input.allows_partial_payment,
    allows_overpayment: input.allows_overpayment,
    min_amount: min!,
    max_amount: max!,
    status: "ACTIVE",
    status_description: null,
    is_deleted: false,
    created_at: now,
    updated_at: now,
  };
  ctx.store.merchant_service.push(service);
  audit(ctx, organisation.id, "COLLECTION_SERVICE_ADDED", {
    service_id: service.id,
    service_code: service.service_code,
  });
  return envelope(201, { id: service.id }, `Service ${service.service_code} added`);
}

function updateService(
  ctx: MockContext,
  organisation: Organisation,
  service: MerchantService
): ApiEnvelope<unknown> {
  const parsed = serviceUpdate.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  if (!isCurrentVersion(input.updated_at, service.updated_at))
    return stale(collectionView(ctx, organisation));
  const { errors, min, max } = serviceProblems(
    ctx,
    organisation.id,
    input,
    input.status === "ACTIVE",
    service
  );
  if (errors.length) return invalid(errors);
  Object.assign(service, {
    currency: input.currency,
    is_default: input.is_default,
    notify_customer: input.notify_customer,
    allows_reversal: input.allows_reversal,
    allows_partial_payment: input.allows_partial_payment,
    allows_overpayment: input.allows_overpayment,
    status: input.status,
    min_amount: min!,
    max_amount: max!,
    updated_at: nowIso(),
  });
  audit(ctx, organisation.id, "COLLECTION_SERVICE_CHANGED", {
    service_id: service.id,
    status: service.status,
    min_amount: service.min_amount,
    max_amount: service.max_amount,
  });
  return envelope(200, { id: service.id }, `Service ${service.service_code} saved`);
}

const windowFields = {
  fee_plan_id: z.number().int(),
  effective_from: iso,
  effective_to: iso.nullish(),
};
/** Collection windows say who pays the fee; payout windows name a destination type (contract). */
const collectionWindowInput = z.strictObject({
  ...windowFields,
  fee_paid_by_customer: z.boolean(),
});
const payoutWindowInput = z.strictObject({
  ...windowFields,
  destination_type: z.string().nullable(),
});
const windowEnd = z.strictObject({ effective_to: iso, updated_at: z.string() });

/** The overlap refusal, naming the window already in place. */
function overlapRefusal(ctx: MockContext, clash: FeePlanWindow) {
  const plan = ctx.store.fee_plan.find((item) => item.id === clash.fee_plan_id);
  return invalid(
    [
      {
        field: "effective_from",
        message: `Overlaps ${plan?.code ?? "another plan"} from ${clash.effective_from.slice(0, 10)}${
          clash.effective_to ? ` to ${clash.effective_to.slice(0, 10)}` : " with no end"
        }`,
      },
    ],
    "FEE_PLAN_OVERLAP",
    "Fee plan windows can't overlap"
  );
}

/**
 * Adds a fee plan window (collection: per service; payout: per destination type, null = all).
 * The plan belongs to the service, is active, is in the right currency, and the window doesn't
 * overlap another of the same service or destination type.
 */
function addWindow(
  ctx: MockContext,
  organisation: Organisation,
  scope:
    | { service: "COLLECTION"; merchantService: MerchantService }
    | { service: "PAYOUT"; currency: string }
): ApiEnvelope<unknown> {
  const parsed = (
    scope.service === "COLLECTION" ? collectionWindowInput : payoutWindowInput
  ).safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input: {
    fee_plan_id: number;
    effective_from: string;
    effective_to?: string | null;
    fee_paid_by_customer?: boolean;
    destination_type?: string | null;
  } = parsed.data;
  const errors: FieldProblem[] = [];
  const currency = scope.service === "COLLECTION" ? scope.merchantService.currency : scope.currency;
  const plan = ctx.store.fee_plan.find(
    (item) => item.id === input.fee_plan_id && item.service === scope.service
  );
  if (!plan || plan.status !== "ACTIVE")
    errors.push({ field: "fee_plan_id", message: "Choose an active fee plan" });
  else if (plan.currency !== currency)
    errors.push({ field: "fee_plan_id", message: `Choose a plan in ${currency}` });
  const destination = scope.service === "PAYOUT" ? (input.destination_type ?? null) : null;
  if (destination && !(DESTINATION_TYPES as readonly string[]).includes(destination))
    errors.push({ field: "destination_type", message: "Choose a destination type" });
  const to = input.effective_to ?? null;
  if (to && Date.parse(to) <= Date.parse(input.effective_from))
    errors.push({ field: "effective_to", message: "After the start" });
  if (errors.length) return invalid(errors);
  const window = { from: input.effective_from, to };
  const siblings = windowsOf(ctx, (row) =>
    scope.service === "COLLECTION"
      ? row.service === "COLLECTION" && row.merchant_service_id === scope.merchantService.id
      : row.service === "PAYOUT" &&
        row.organisation_id === organisation.id &&
        row.destination_type === destination
  );
  const clash = siblings.find((row) =>
    windowsOverlap(window, { from: row.effective_from, to: row.effective_to })
  );
  if (clash) return overlapRefusal(ctx, clash);
  const now = nowIso();
  const row: FeePlanWindow = {
    id: nextId(ctx.store.fee_plan_window),
    service: scope.service,
    organisation_id: organisation.id,
    merchant_service_id: scope.service === "COLLECTION" ? scope.merchantService.id : null,
    destination_type: destination,
    fee_plan_id: input.fee_plan_id,
    fee_paid_by_customer: scope.service === "COLLECTION" && (input.fee_paid_by_customer ?? false),
    effective_from: new Date(input.effective_from).toISOString(),
    effective_to: to ? new Date(to).toISOString() : null,
    is_deleted: false,
    created_at: now,
    updated_at: now,
  };
  ctx.store.fee_plan_window.push(row);
  audit(ctx, organisation.id, `${scope.service}_FEE_PLAN_ASSIGNED`, {
    fee_plan: plan!.code,
    destination_type: destination,
    effective_from: row.effective_from,
    effective_to: row.effective_to,
  });
  return envelope(201, { id: row.id }, `${plan!.code} assigned`);
}

/** Ends (or moves the end of) a fee plan window, keeping it clear of the others. */
function endWindow(
  ctx: MockContext,
  organisation: Organisation,
  row: FeePlanWindow,
  fresh: () => unknown
): ApiEnvelope<unknown> {
  const parsed = windowEnd.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  if (!isCurrentVersion(input.updated_at, row.updated_at)) return stale(fresh());
  if (Date.parse(input.effective_to) <= Date.parse(row.effective_from))
    return invalid([{ field: "effective_to", message: "After the start" }]);
  const window = { from: row.effective_from, to: input.effective_to };
  const clash = windowsOf(
    ctx,
    (other) =>
      other.id !== row.id &&
      other.service === row.service &&
      other.organisation_id === row.organisation_id &&
      other.merchant_service_id === row.merchant_service_id &&
      other.destination_type === row.destination_type
  ).find((other) => windowsOverlap(window, { from: other.effective_from, to: other.effective_to }));
  if (clash) return overlapRefusal(ctx, clash);
  const old = { effective_to: row.effective_to };
  Object.assign(row, {
    effective_to: new Date(input.effective_to).toISOString(),
    updated_at: nowIso(),
  });
  audit(
    ctx,
    organisation.id,
    `${row.service}_FEE_PLAN_ENDED`,
    { fee_plan_window_id: row.id, effective_to: row.effective_to },
    old
  );
  return envelope(200, { id: row.id }, "Fee plan window saved");
}

const paybillInput = z.strictObject({
  collection_account_id: z.number().int(),
  accept_merchant_prefix: z.boolean(),
  accept_generated_ref: z.boolean(),
});
const paybillUpdate = z.strictObject({
  accept_merchant_prefix: z.boolean(),
  accept_generated_ref: z.boolean(),
  status: z.enum(["ACTIVE", "DISABLED"]),
  updated_at: z.string(),
});

function methodProblems(
  input: { accept_merchant_prefix: boolean; accept_generated_ref: boolean },
  merchant: CollectionMerchant
): FieldProblem[] {
  if (!input.accept_merchant_prefix && !input.accept_generated_ref)
    return [{ field: "accept_merchant_prefix", message: "Choose at least one way to pay" }];
  if (input.accept_merchant_prefix && !merchant.merchant_code)
    return [
      {
        field: "accept_merchant_prefix",
        message: "Set the merchant code first: customers type it before their reference",
      },
    ];
  return [];
}

function linkPaybill(
  ctx: MockContext,
  organisation: Organisation,
  merchant: CollectionMerchant
): ApiEnvelope<unknown> {
  const parsed = paybillInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const errors = methodProblems(input, merchant);
  const account = ctx.store.collection_account.find(
    (row) => row.id === input.collection_account_id
  );
  if (!account || account.status !== "ACTIVE")
    errors.push({ field: "collection_account_id", message: "Choose an active paybill" });
  if (errors.length) return invalid(errors);
  const existing = ctx.store.merchant_collection_account.find(
    (row) => row.organisation_id === organisation.id && row.collection_account_id === account!.id
  );
  if (existing && !existing.is_deleted)
    return invalid(
      [{ field: "collection_account_id", message: "Already linked to this merchant" }],
      "DUPLICATE"
    );
  const now = nowIso();
  if (existing)
    // Re-adding a removed link restores it (rule 10).
    Object.assign(existing, {
      ...input,
      status: "ACTIVE",
      status_description: null,
      is_deleted: false,
      updated_at: now,
    });
  else
    ctx.store.merchant_collection_account.push({
      id: nextId(ctx.store.merchant_collection_account),
      organisation_id: organisation.id,
      collection_account_id: account!.id,
      accept_merchant_prefix: input.accept_merchant_prefix,
      accept_generated_ref: input.accept_generated_ref,
      status: "ACTIVE",
      status_description: null,
      is_deleted: false,
      created_at: now,
      updated_at: now,
    });
  audit(ctx, organisation.id, "PAYBILL_LINKED", {
    shortcode: account!.shortcode,
    accept_merchant_prefix: input.accept_merchant_prefix,
    accept_generated_ref: input.accept_generated_ref,
  });
  return envelope(201, null, `Paybill ${account!.shortcode} linked`);
}

function updatePaybill(
  ctx: MockContext,
  organisation: Organisation,
  merchant: CollectionMerchant,
  linkId: number
): ApiEnvelope<unknown> {
  const link = ctx.store.merchant_collection_account.find(
    (row) => row.id === linkId && row.organisation_id === organisation.id && !row.is_deleted
  );
  if (!link) return envelope(404);
  const parsed = paybillUpdate.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  if (!isCurrentVersion(input.updated_at, link.updated_at))
    return stale(collectionView(ctx, organisation));
  const errors = methodProblems(input, merchant);
  if (errors.length) return invalid(errors);
  const changes = {
    accept_merchant_prefix: input.accept_merchant_prefix,
    accept_generated_ref: input.accept_generated_ref,
    status: input.status,
  };
  Object.assign(link, changes, { updated_at: nowIso() });
  audit(ctx, organisation.id, "PAYBILL_LINK_CHANGED", { link_id: link.id, ...changes });
  return envelope(200, null, "Paybill link saved");
}

// ---------- Payout (ONB-08) ----------

function payoutMerchant(ctx: MockContext, organisation: Organisation) {
  if (!syncedFeature(ctx, organisation, "PSP_PAYOUT")) return undefined;
  const { store } = ctx;
  let row = store.payout_merchant.find((item) => item.merchant_id === organisation.id);
  if (!row) {
    const now = nowIso();
    row = {
      merchant_id: organisation.id,
      payouts_enabled: false,
      auto_approve_staff_payouts: false,
      approval_required: true,
      approval_threshold: null,
      per_payout_limit: "150000",
      daily_limit: "1000000",
      payout_webhook_url: null,
      webhook_retry_policy_id: 1,
      created_at: now,
      updated_at: now,
    };
    store.payout_merchant.push(row);
  }
  return row;
}

const currencyOf = (organisation: Organisation) =>
  COUNTRY_CURRENCY[organisation.country_code] ?? "KES";

function beneficiaryView(ctx: MockContext, row: BeneficiaryRow) {
  const enquiry = ctx.store.name_enquiry
    .filter((item) => item.beneficiary_id === row.id)
    .sort((a, b) => b.requested_at.localeCompare(a.requested_at) || b.id - a.id)[0];
  return {
    id: row.public_id,
    destination_type: row.destination_type,
    country_code: row.country_code,
    display_name: row.display_name,
    bank_code: row.bank_code,
    bank_name: BANKS.find((bank) => bank.code === row.bank_code)?.name ?? null,
    mobile_provider: row.mobile_provider,
    destination_masked: row.destination_masked,
    verified_name: row.verified_name,
    verification_status: row.verification_status,
    verified_at: row.verified_at,
    is_settlement_account: row.is_settlement_account,
    status: row.status,
    updated_at: row.updated_at,
    last_enquiry: enquiry
      ? {
          result: enquiry.result,
          returned_name: enquiry.returned_name,
          match_score: enquiry.match_score,
          requested_at: enquiry.requested_at,
        }
      : null,
  };
}

function payoutView(ctx: MockContext, organisation: Organisation) {
  const merchant = payoutMerchant(ctx, organisation);
  if (!merchant) return { synced: false };
  const { store } = ctx;
  const feature = syncedFeature(ctx, organisation, "PSP_PAYOUT")!;
  return {
    synced: true,
    trading_name: organisation.trading_name,
    country_code: organisation.country_code,
    identity_status: effectiveStatus(store, organisation),
    currency: currencyOf(organisation),
    payouts_enabled: merchant.payouts_enabled,
    auto_approve_staff_payouts: merchant.auto_approve_staff_payouts,
    approval_required: merchant.approval_required,
    approval_threshold: merchant.approval_threshold,
    per_payout_limit: merchant.per_payout_limit,
    daily_limit: merchant.daily_limit,
    payout_webhook_url: merchant.payout_webhook_url,
    webhook_retry_policy_id: merchant.webhook_retry_policy_id,
    updated_at: merchant.updated_at,
    fee_plans: windowsOf(
      ctx,
      (row) => row.service === "PAYOUT" && row.organisation_id === organisation.id
    ).map((row) => windowView(ctx, row)),
    settlement_accounts: store.beneficiary
      // The settlement account and the candidates onboarding added (MER-06 lists the rest).
      .filter((row) => row.merchant_id === organisation.id)
      .map((row) => beneficiaryView(ctx, row)),
    live: isFeatureLive(store, organisation, feature),
    options: {
      retry_policies: store.webhook_retry_policy
        .filter((policy) => policy.status === "ACTIVE")
        .map((policy) => ({
          id: policy.id,
          code: policy.policy_code,
          max_attempts: policy.max_attempts,
        })),
      fee_plans: store.fee_plan
        .filter((plan) => plan.service === "PAYOUT" && plan.status === "ACTIVE")
        .map(({ id, code, name, currency }) => ({ id, code, name, currency })),
      destination_types: DESTINATION_TYPES,
      banks: BANKS,
      mobile_providers: MOBILE_PROVIDERS,
    },
  };
}

const payoutInput = z.strictObject({
  approval_required: z.boolean(),
  approval_threshold: z.string().nullable(),
  per_payout_limit: z.string(),
  daily_limit: z.string(),
  payout_webhook_url: z.string().trim().nullable(),
  webhook_retry_policy_id: z.number().int(),
  updated_at: z.string(),
});

function savePayout(
  ctx: MockContext,
  organisation: Organisation,
  merchant: PayoutMerchant
): ApiEnvelope<unknown> {
  const parsed = payoutInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  if (!isCurrentVersion(input.updated_at, merchant.updated_at))
    return stale(payoutView(ctx, organisation));
  const errors: FieldProblem[] = [];
  const perPayout = parseWholeAmount(input.per_payout_limit, { min: BigInt(1) });
  const daily = parseWholeAmount(input.daily_limit, { min: BigInt(1) });
  if (perPayout === null)
    errors.push({ field: "per_payout_limit", message: "A whole amount above 0" });
  if (daily === null) errors.push({ field: "daily_limit", message: "A whole amount above 0" });
  else if (perPayout !== null && BigInt(daily) < BigInt(perPayout))
    errors.push({ field: "daily_limit", message: "At least the per-payout limit" });
  const threshold =
    input.approval_threshold === null || input.approval_threshold.trim() === ""
      ? null
      : parseWholeAmount(input.approval_threshold);
  if (input.approval_threshold?.trim() && threshold === null)
    errors.push({ field: "approval_threshold", message: "A whole amount, or empty" });
  const webhook = input.payout_webhook_url || null;
  if (webhook && !isHttpsUrl(webhook))
    errors.push({ field: "payout_webhook_url", message: "Start with https://" });
  if (
    !ctx.store.webhook_retry_policy.some(
      (policy) => policy.id === input.webhook_retry_policy_id && policy.status === "ACTIVE"
    )
  )
    errors.push({ field: "webhook_retry_policy_id", message: "Choose a retry policy" });
  if (errors.length) return invalid(errors);
  const old = {
    approval_required: merchant.approval_required,
    approval_threshold: merchant.approval_threshold,
    per_payout_limit: merchant.per_payout_limit,
    daily_limit: merchant.daily_limit,
  };
  Object.assign(merchant, {
    approval_required: input.approval_required,
    approval_threshold: threshold,
    per_payout_limit: perPayout!,
    daily_limit: daily!,
    payout_webhook_url: webhook,
    webhook_retry_policy_id: input.webhook_retry_policy_id,
    updated_at: nowIso(),
  });
  audit(
    ctx,
    organisation.id,
    "PAYOUT_SETTINGS_CHANGED",
    {
      approval_required: merchant.approval_required,
      approval_threshold: merchant.approval_threshold,
      per_payout_limit: merchant.per_payout_limit,
      daily_limit: merchant.daily_limit,
      payout_webhook_url: webhook,
    },
    old
  );
  return envelope(200, payoutView(ctx, organisation), "Payout settings saved");
}

const settlementInput = z.strictObject({
  destination_type: z.enum(["BANK_ACCOUNT", "MOBILE_MONEY"]),
  country_code: z.string(),
  display_name: z.string().trim().min(1, "Required").max(120, "At most 120 characters"),
  bank_code: z.string().nullish(),
  account_number: z.string().nullish(),
  mobile_provider: z.string().nullish(),
  phone_number: z.string().nullish(),
});

function addSettlementAccount(ctx: MockContext, organisation: Organisation): ApiEnvelope<unknown> {
  const parsed = settlementInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const errors: FieldProblem[] = [];
  if (!MERCHANT_OPTIONS.countries.some((country) => country.code === input.country_code))
    errors.push({ field: "country_code", message: "Choose a country from the list" });
  let destination = "";
  if (input.destination_type === "BANK_ACCOUNT") {
    if (
      !BANKS.some(
        (bank) => bank.code === input.bank_code && bank.country_code === input.country_code
      )
    )
      errors.push({ field: "bank_code", message: "Choose a bank in this country" });
    const number = (input.account_number ?? "").replace(/\s+/g, "");
    if (!/^\d{6,20}$/.test(number))
      errors.push({ field: "account_number", message: "6 to 20 digits" });
    destination = number;
  } else {
    if (
      !MOBILE_PROVIDERS.some(
        (provider) =>
          provider.code === input.mobile_provider && provider.country_code === input.country_code
      )
    )
      errors.push({ field: "mobile_provider", message: "Choose a provider in this country" });
    const phone = input.phone_number ? toE164Digits(input.phone_number) : undefined;
    if (!phone) errors.push({ field: "phone_number", message: "Enter a valid phone number" });
    destination = phone ?? "";
  }
  if (errors.length) return invalid(errors);
  const fingerprint = `${input.destination_type}:${input.bank_code ?? input.mobile_provider}:${destination}`;
  const duplicate = ctx.store.beneficiary.some(
    (row) =>
      row.merchant_id === organisation.id &&
      `${row.destination_type}:${row.bank_code ?? row.mobile_provider}:${row.destination}` ===
        fingerprint
  );
  if (duplicate)
    return invalid(
      [
        {
          field: input.destination_type === "BANK_ACCOUNT" ? "account_number" : "phone_number",
          message: "This merchant already has this account",
        },
      ],
      "DUPLICATE"
    );
  const now = nowIso();
  const row: BeneficiaryRow = {
    id: nextId(ctx.store.beneficiary),
    public_id: crypto.randomUUID(),
    merchant_id: organisation.id,
    destination_type: input.destination_type,
    country_code: input.country_code,
    display_name: input.display_name,
    destination,
    destination_masked: `••••••${destination.slice(-4)}`,
    bank_code: input.destination_type === "BANK_ACCOUNT" ? input.bank_code! : null,
    mobile_provider: input.destination_type === "MOBILE_MONEY" ? input.mobile_provider! : null,
    verified_name: null,
    verification_status: "UNVERIFIED",
    verified_at: null,
    business_shortcode: null,
    business_account_ref: null,
    is_settlement_account: false,
    status: "ACTIVE",
    status_description: null,
    created_by_principal_type: "PLATFORM_STAFF",
    created_by_principal_id: ctx.userId,
    created_at: now,
    updated_at: now,
  };
  ctx.store.beneficiary.push(row);
  audit(ctx, organisation.id, "SETTLEMENT_ACCOUNT_ADDED", {
    beneficiary_id: row.public_id,
    destination_type: row.destination_type,
    destination: row.destination_masked,
  });
  return envelope(
    201,
    beneficiaryView(ctx, row),
    "Account added. Run a name enquiry to verify it."
  );
}

/**
 * Asks the mock's provider who holds the account: numbers ending 0000 aren't found, ending 1111
 * belong to someone else's name; the rest match the display name.
 */
function nameEnquiry(
  ctx: MockContext,
  organisation: Organisation,
  row: BeneficiaryRow
): ApiEnvelope<unknown> {
  const now = nowIso();
  const notFound = row.destination.endsWith("0000");
  const partial = row.destination.endsWith("1111");
  const result = notFound ? "ACCOUNT_NOT_FOUND" : partial ? "PARTIAL_MATCH" : "MATCH";
  const returned = notFound ? null : partial ? "A N OTHER" : row.display_name.toUpperCase();
  ctx.store.name_enquiry.push({
    id: nextId(ctx.store.name_enquiry),
    beneficiary_id: row.id,
    provider: row.bank_code ? "PESALINK" : (row.mobile_provider ?? "PROVIDER"),
    returned_name: returned,
    match_score: notFound ? null : partial ? 41 : 96,
    result,
    requested_at: now,
  });
  const status = result === "MATCH" ? "VERIFIED" : notFound ? "FAILED" : "NAME_MISMATCH";
  Object.assign(row, {
    verification_status: status,
    verified_name: returned,
    verified_at: status === "VERIFIED" ? now : null,
    // An account that no longer verifies can't stay the settlement account.
    is_settlement_account: status === "VERIFIED" ? row.is_settlement_account : false,
    updated_at: now,
  });
  audit(ctx, organisation.id, "NAME_ENQUIRY_RUN", {
    beneficiary_id: row.public_id,
    result,
    verification_status: status,
  });
  const message =
    status === "VERIFIED"
      ? `Verified: the account is in the name ${returned}`
      : status === "NAME_MISMATCH"
        ? `The account is in another name (${returned})`
        : "The provider couldn't find this account";
  return envelope(200, beneficiaryView(ctx, row), message);
}

const versionInput = z.strictObject({ updated_at: z.string() });

function designate(
  ctx: MockContext,
  organisation: Organisation,
  row: BeneficiaryRow
): ApiEnvelope<unknown> {
  const parsed = versionInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  if (!isCurrentVersion(parsed.data.updated_at, row.updated_at))
    return stale(payoutView(ctx, organisation));
  if (row.verification_status !== "VERIFIED")
    return refused(
      422,
      "NOT_VERIFIED",
      "Only a verified account can be the settlement account. Run a name enquiry first."
    );
  if (row.status !== "ACTIVE")
    return invalid([{ field: "status", message: "This account is disabled" }]);
  const now = nowIso();
  const replaced = ctx.store.beneficiary.filter(
    (other) =>
      other.merchant_id === organisation.id &&
      other.country_code === row.country_code &&
      other.is_settlement_account &&
      other.id !== row.id
  );
  for (const other of replaced)
    Object.assign(other, { is_settlement_account: false, updated_at: now });
  Object.assign(row, { is_settlement_account: true, updated_at: now });
  audit(ctx, organisation.id, "SETTLEMENT_ACCOUNT_DESIGNATED", {
    beneficiary_id: row.public_id,
    destination: row.destination_masked,
    replaced: replaced.map((other) => other.public_id),
  });
  return envelope(200, beneficiaryView(ctx, row), "Settlement account set");
}

const enableInput = z.strictObject({
  enabled: z.boolean(),
  reason: z.string().nullish(),
  updated_at: z.string(),
});

function switchPayouts(
  ctx: MockContext,
  organisation: Organisation,
  merchant: PayoutMerchant
): ApiEnvelope<unknown> {
  const parsed = enableInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  let why: string | null = null;
  if (!input.enabled) {
    const checked = reason.safeParse(input.reason ?? "");
    if (!checked.success)
      return invalid([{ field: "reason", message: "Give a reason of at least 3 characters" }]);
    why = checked.data;
  }
  if (!isCurrentVersion(input.updated_at, merchant.updated_at))
    return stale(payoutView(ctx, organisation));
  if (input.enabled) {
    const status = effectiveStatus(ctx.store, organisation);
    if (status !== "ACTIVE")
      return refused(
        422,
        "MERCHANT_NOT_ACTIVE",
        `Payouts can be enabled only for an active merchant; this one is ${status.toLowerCase().replace(/_/g, " ")}`
      );
  }
  Object.assign(merchant, { payouts_enabled: input.enabled, updated_at: nowIso() });
  audit(ctx, organisation.id, input.enabled ? "PAYOUTS_ENABLED" : "PAYOUTS_DISABLED", {
    payouts_enabled: input.enabled,
    ...(why ? { reason: why } : {}),
  });
  return envelope(
    200,
    payoutView(ctx, organisation),
    input.enabled ? "Payouts enabled" : "Payouts disabled"
  );
}

/**
 * Automatic payouts for staff- and platform-made payouts (PAY-02, decided 2026-11-12): skipping
 * the second person is sensitive, so a reason is needed both ways and the switch is audited.
 */
function switchAutoApproval(
  ctx: MockContext,
  organisation: Organisation,
  merchant: PayoutMerchant
): ApiEnvelope<unknown> {
  const parsed = enableInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const checked = reason.safeParse(input.reason ?? "");
  if (!checked.success)
    return invalid([{ field: "reason", message: "Give a reason of at least 3 characters" }]);
  if (!isCurrentVersion(input.updated_at, merchant.updated_at))
    return stale(payoutView(ctx, organisation));
  Object.assign(merchant, { auto_approve_staff_payouts: input.enabled, updated_at: nowIso() });
  audit(
    ctx,
    organisation.id,
    input.enabled ? "PAYOUT_AUTO_APPROVAL_ON" : "PAYOUT_AUTO_APPROVAL_OFF",
    {
      auto_approve_staff_payouts: input.enabled,
      reason: checked.data,
    }
  );
  return envelope(
    200,
    payoutView(ctx, organisation),
    input.enabled
      ? "Back office payouts go out without approval"
      : "Back office payouts need approval again"
  );
}

/**
 * `/merchants/:id/collection…` and `/merchants/:id/payout…`, after the merchant is found and
 * `psp.merchant.view` checked. Returns undefined for other paths.
 */
export function handleMerchantSetup(
  ctx: MockContext,
  organisation: Organisation,
  can: Can,
  once: Once
): ApiEnvelope<unknown> | undefined {
  const { parts, request } = ctx;
  const method = request.method;
  const [, , area, sub, subId, leaf, leafId] = parts;

  if (area === "collection") {
    if (parts.length === 3 && method === "GET")
      return envelope(200, collectionView(ctx, organisation));
    const merchant = () => collectionMerchant(ctx, organisation);
    const write = (code: string, run: (row: CollectionMerchant) => ApiEnvelope<unknown>) => {
      if (!can(code)) return envelope(403);
      const row = merchant();
      return row ? once(() => run(row)) : notSynced("collection");
    };
    if (parts.length === 3 && method === "PATCH")
      return write(P.merchantEdit, (row) => saveCollection(ctx, organisation, row));
    if (sub === "services") {
      if (parts.length === 4 && method === "POST")
        return write(P.merchantEdit, () => addService(ctx, organisation));
      const service = servicesOf(ctx, organisation.id).find((row) => row.id === Number(subId));
      if (!service) return envelope(404);
      if (parts.length === 5 && method === "PATCH")
        return write(P.merchantEdit, () => updateService(ctx, organisation, service));
      if (leaf === "fee-plans" && parts.length === 6 && method === "POST")
        return write(P.feeManage, () =>
          addWindow(ctx, organisation, { service: "COLLECTION", merchantService: service })
        );
      if (leaf === "fee-plans" && parts.length === 7 && method === "PATCH") {
        const row = windowsOf(
          ctx,
          (item) =>
            item.service === "COLLECTION" &&
            item.merchant_service_id === service.id &&
            item.id === Number(leafId)
        )[0];
        if (!row) return envelope(404);
        return write(P.feeManage, () =>
          endWindow(ctx, organisation, row, () => collectionView(ctx, organisation))
        );
      }
    }
    if (sub === "paybills") {
      if (parts.length === 4 && method === "POST")
        return write(P.merchantEdit, (row) => linkPaybill(ctx, organisation, row));
      if (parts.length === 5 && method === "PATCH")
        return write(P.merchantEdit, (row) => updatePaybill(ctx, organisation, row, Number(subId)));
    }
    return envelope(422);
  }

  if (area === "payout") {
    if (parts.length === 3 && method === "GET") return envelope(200, payoutView(ctx, organisation));
    const write = (code: string, run: (row: PayoutMerchant) => ApiEnvelope<unknown>) => {
      if (!can(code)) return envelope(403);
      const row = payoutMerchant(ctx, organisation);
      return row ? once(() => run(row)) : notSynced("payout");
    };
    if (parts.length === 3 && method === "PATCH")
      return write(P.merchantEdit, (row) => savePayout(ctx, organisation, row));
    if (sub === "enabled" && parts.length === 4 && method === "POST")
      return write(P.payoutEnable, (row) => switchPayouts(ctx, organisation, row));
    if (sub === "auto-approval" && parts.length === 4 && method === "POST")
      return write(P.payoutEnable, (row) => switchAutoApproval(ctx, organisation, row));
    if (sub === "fee-plans") {
      if (parts.length === 4 && method === "POST")
        return write(P.payoutFeeManage, () =>
          addWindow(ctx, organisation, { service: "PAYOUT", currency: currencyOf(organisation) })
        );
      if (parts.length === 5 && method === "PATCH") {
        const row = windowsOf(
          ctx,
          (item) =>
            item.service === "PAYOUT" &&
            item.organisation_id === organisation.id &&
            item.id === Number(subId)
        )[0];
        if (!row) return envelope(404);
        return write(P.payoutFeeManage, () =>
          endWindow(ctx, organisation, row, () => payoutView(ctx, organisation))
        );
      }
    }
    if (sub === "settlement-accounts") {
      if (parts.length === 4 && method === "POST")
        return write(P.merchantEdit, () => addSettlementAccount(ctx, organisation));
      const row = ctx.store.beneficiary.find(
        (item) => item.public_id === subId && item.merchant_id === organisation.id
      );
      if (!row) return envelope(404);
      if (leaf === "name-enquiry" && parts.length === 6 && method === "POST")
        return write(P.merchantEdit, () => nameEnquiry(ctx, organisation, row));
      if (leaf === "designate" && parts.length === 6 && method === "POST")
        return write(P.merchantEdit, () => designate(ctx, organisation, row));
    }
    return envelope(422);
  }
  return undefined;
}
