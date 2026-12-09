import { z } from "zod";
import {
  ACCOUNT_TYPES,
  CALCULATION_BASES,
  PAYOUT_CHARGE_CATEGORIES,
  FEE_TYPES,
  MCC_PATTERN,
  MERCHANT_PAGE_SIZE,
  MERCHANT_PAGE_SIZES,
  MERCHANT_CODE_PATTERN,
  ON_OFF_STATUSES,
  PAID_BY,
} from "./model";

/*
 * collection-service's `/config/**` response DTOs, and the dashboard's form inputs. Statuses parse
 * as plain strings so a new value never breaks a page; amounts arrive as exact decimal strings
 * (the transport keeps `minAmount`/`maxAmount` as their source text).
 */

const text = z
  .string()
  .nullish()
  .transform((value) => value ?? null);
const id = z.number().int();
const optionalId = id.nullish().transform((value) => value ?? null);
const exact = z.string().regex(/^-?\d+(?:\.\d+)?$/);

export const merchantSchema = z.object({
  id,
  organisationId: id,
  tradingName: z.string(),
  email: text,
  countryId: optionalId,
  countryName: text,
  identityStatus: z.string(),
  merchantCode: text,
  industryMcc: text,
  /** payout-service only: the merchant Finance's system payouts are sent as. */
  system: z.boolean().optional().default(false),
  deleted: z.boolean().optional().default(false),
  createdAt: text,
  updatedAt: text,
});

/**
 * One page of merchants. collection-service pages as `records`/`totalRecords` (page numbers from
 * 1); payout-service returns a Spring-style page (`content`/`totalElements`, the page number from
 * 0 as `page`, or Spring's own `number`). Both read as the first shape.
 */
export const merchantPageSchema = z.union([
  z.object({
    records: z.array(merchantSchema),
    pageNumber: z.number().int(),
    pageSize: z.number().int(),
    totalRecords: z.number().int(),
    totalPages: z.number().int(),
  }),
  z
    .object({
      content: z.array(merchantSchema),
      page: z.number().int().optional(),
      number: z.number().int().optional(),
      size: z.number().int(),
      totalElements: z.number().int(),
      totalPages: z.number().int(),
    })
    .transform((page) => ({
      records: page.content,
      pageNumber: (page.page ?? page.number ?? 0) + 1,
      pageSize: page.size,
      totalRecords: page.totalElements,
      totalPages: page.totalPages,
    })),
]);

export const merchantServiceSchema = z.object({
  id,
  merchantId: id,
  serviceCode: z.string(),
  // collection-service only: payout services have no customer SMS.
  notifyCustomer: z.boolean().optional().default(false),
  minAmount: exact,
  maxAmount: exact,
  // payout-service only: the day's cap, and the amount from which a payout waits for approval
  // (null: no approval step).
  dailyLimit: exact.nullish().transform((value) => value ?? null),
  approvalThreshold: exact.nullish().transform((value) => value ?? null),
  status: z.string(),
  statusDescription: text,
  createdAt: text,
  updatedAt: text,
});

export const serviceChargeSchema = z.object({
  id,
  merchantServiceId: id,
  chargeTypeId: id,
  feePlanId: id,
  paidBy: z.string(),
  payeeRef: text,
  effectiveFrom: text,
  effectiveTo: text,
  createdAt: text,
  updatedAt: text,
});

export const paybillLinkSchema = z.object({
  id,
  merchantId: id,
  collectionAccountId: id,
  shortcode: text,
  accountName: text,
  accountType: text,
  accountStatus: text,
  providerCode: text,
  providerName: text,
  currencyCode: text,
  status: z.string(),
  statusDescription: text,
  createdAt: text,
  updatedAt: text,
});

export const webhookEndpointSchema = z.object({
  id,
  merchantId: id,
  eventGroup: z.string(),
  url: z.string(),
  status: z.string(),
  createdAt: text,
  updatedAt: text,
});

export const paybillSchema = z.object({
  id,
  paymentProviderId: id,
  providerCode: text,
  providerName: text,
  accountType: z.string(),
  shortcode: z.string(),
  name: z.string(),
  currencyId: optionalId,
  currencyCode: text,
  status: z.string(),
  statusDescription: text,
  createdAt: text,
  updatedAt: text,
});

export const paymentProviderSchema = z.object({
  id,
  code: z.string(),
  name: z.string(),
  providerType: text,
  countryId: optionalId,
  countryName: text,
  status: z.string(),
  statusDescription: text,
  createdAt: text,
  updatedAt: text,
});

/** Any created or updated row: only its id is read back. */
export const savedSchema = z.object({ id }).passthrough();

// ── Form inputs ──────────────────────────────────────────────────────────────────────────

const positiveId = z.number().int().positive();
const status = z.enum(ON_OFF_STATUSES, "Choose a status");
const statusNote = z
  .string()
  .trim()
  .max(255, "Use at most 255 characters")
  .transform((value) => value || null);
/** Whole units, typed with or without separators; checked by `parseWholeAmount` in the action. */
const typedAmount = z.string().trim().max(24, "Too long");
const httpsUrl = z
  .string()
  .trim()
  .max(500, "Use at most 500 characters")
  .regex(/^https:\/\/\S+$/, "Use an https:// address");

export const merchantQuerySchema = z.object({
  search: z.string().trim().max(150).catch(""),
  merchantCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{0,8}$/)
    .catch(""),
  identityStatus: z
    .string()
    .regex(/^[A-Z_]{0,30}$/)
    .catch(""),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
  size: z.coerce
    .number()
    .refine((value) => (MERCHANT_PAGE_SIZES as readonly number[]).includes(value))
    .catch(MERCHANT_PAGE_SIZE),
});

export const merchantSettingsInput = z.object({
  merchantId: positiveId,
  merchantCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(MERCHANT_CODE_PATTERN, "3 to 8 capitals and digits, starting with a letter"),
  industryMcc: z.string().trim().regex(MCC_PATTERN, "Four digits, e.g. 5411"),
  /** payout-service only; left out, the flag stays as it is. */
  system: z.boolean().optional(),
});

export const serviceCreateInput = z.object({
  merchantId: positiveId,
  serviceCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{1,40}$/, "Up to 40 capitals, digits, dashes or underscores"),
  notifyCustomer: z.boolean(),
  minAmount: typedAmount,
  maxAmount: typedAmount,
});

export const serviceUpdateInput = z.object({
  merchantId: positiveId,
  serviceId: positiveId,
  notifyCustomer: z.boolean(),
  minAmount: typedAmount,
  maxAmount: typedAmount,
  status,
  statusDescription: statusNote,
});

/** A date-time as `<input type="datetime-local">` gives it, read as East Africa Time. */
export const localDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time");

export const chargeAssignInput = z
  .object({
    merchantId: positiveId,
    serviceId: positiveId,
    chargeTypeId: z.number("Choose a charge type").int().positive("Choose a charge type"),
    feePlanId: z.number("Choose a fee plan").int().positive("Choose a fee plan"),
    paidBy: z.enum(PAID_BY, "Choose who pays"),
    payeeRef: z
      .string()
      .trim()
      .max(100, "Use at most 100 characters")
      .transform((value) => value || null),
    effectiveFrom: localDateTime,
    effectiveTo: z.union([z.literal(""), localDateTime]),
  })
  .refine((value) => !value.effectiveTo || value.effectiveTo > value.effectiveFrom, {
    message: "Ends after it starts",
    path: ["effectiveTo"],
  });

export const linkCreateInput = z.object({
  merchantId: positiveId,
  collectionAccountId: z.number("Choose a paybill").int().positive("Choose a paybill"),
});

export const linkStatusInput = z.object({
  merchantId: positiveId,
  linkId: positiveId,
  status,
  statusDescription: statusNote,
});

/**
 * payout-service: where the endpoint's signing secret lives (a vault reference, never the secret
 * itself). Left out for collection-service, which signs with its own key.
 */
const signingSecretRef = z
  .string()
  .trim()
  .max(200, "Use at most 200 characters")
  .regex(/^[a-z][a-z0-9+.-]*:\/\/\S+$/, "A reference such as vault://payout/webhooks/acme")
  .optional();

export const webhookCreateInput = z.object({
  merchantId: positiveId,
  eventGroup: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{1,39}$/, "Capitals, digits and underscores, e.g. COLLECTIONS"),
  url: httpsUrl,
  signingSecretRef,
});

export const webhookUpdateInput = z.object({
  merchantId: positiveId,
  endpointId: positiveId,
  url: httpsUrl,
  status,
  signingSecretRef,
});

const chargeTypeFields = {
  name: z.string().trim().min(1, "Required").max(120, "Use at most 120 characters"),
  category: z.enum(PAYOUT_CHARGE_CATEGORIES, "Choose a category"),
  ledgerAccountCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_]{1,60}$/, "Capitals, digits and underscores"),
  calculationBase: z.enum(CALCULATION_BASES, "Choose what it's calculated on"),
  baseChargeTypeId: z.number().int().positive().nullable(),
  mandatory: z.boolean(),
  sortOrder: z.number("Enter a number").int("Whole numbers only").min(0).max(32_767),
  // payout-service only: the plan and payer a new service charge of this type starts with.
  defaultFeePlanId: z.number().int().positive().nullable().optional(),
  defaultPaidBy: z.enum(PAID_BY).nullable().optional(),
};
/** The service's rule: a charge on another charge names it; one on the amount doesn't. */
const baseRule = <T extends { calculationBase: string; baseChargeTypeId: number | null }>(
  value: T
) => (value.calculationBase === "CHARGE") === (value.baseChargeTypeId !== null);
const baseRuleProblem = {
  message: "Choose the charge it's calculated on",
  path: ["baseChargeTypeId"],
};

export const chargeTypeCreateInput = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z][A-Z0-9_]{1,59}$/, "Capitals, digits and underscores, e.g. PLATFORM_FEE"),
    ...chargeTypeFields,
  })
  .refine(baseRule, baseRuleProblem);

export const chargeTypeUpdateInput = z
  .object({ id: positiveId, ...chargeTypeFields, status })
  .refine(baseRule, baseRuleProblem);

export const feePlanCreateInput = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_-]{1,39}$/, "Capitals, digits, dashes or underscores, e.g. STD-KE"),
  name: z.string().trim().min(1, "Required").max(120, "Use at most 120 characters"),
  currencyId: z.number("Choose a currency").int().positive("Choose a currency"),
});

export const feePlanUpdateInput = z.object({
  id: positiveId,
  name: z.string().trim().min(1, "Required").max(120, "Use at most 120 characters"),
  currencyId: z.number("Choose a currency").int().positive("Choose a currency"),
  status,
  statusDescription: statusNote,
});

export const tierInput = z.object({
  feePlanId: positiveId,
  /** Absent when adding a band. */
  tierId: positiveId.optional(),
  feeType: z.enum(FEE_TYPES, "Choose a fee type"),
  minAmount: typedAmount,
  maxAmount: typedAmount,
  fixedFee: typedAmount,
  feePercent: z
    .string()
    .trim()
    .regex(/^\d{1,3}(?:\.\d{1,4})?$/, "A percentage such as 1.5")
    .refine((value) => Number(value) <= 100, "At most 100"),
  minFee: typedAmount,
  maxFee: typedAmount,
});

export const tierDeleteInput = z.object({ feePlanId: positiveId, tierId: positiveId });

export const paybillCreateInput = z.object({
  paymentProviderId: z.number("Choose a provider").int().positive("Choose a provider"),
  accountType: z.enum(ACCOUNT_TYPES, "Choose a type"),
  shortcode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{1,30}$/, "Letters and digits, up to 30"),
  name: z.string().trim().min(1, "Required").max(100, "Use at most 100 characters"),
  currencyId: z.number("Choose a currency").int().positive("Choose a currency"),
});

export const paybillUpdateInput = z.object({
  id: positiveId,
  name: z.string().trim().min(1, "Required").max(100, "Use at most 100 characters"),
  status,
  statusDescription: statusNote,
});

export const countryToggleInput = z.object({ id: positiveId, enabled: z.boolean() });
export const currencyToggleInput = z.object({ id: positiveId, deleted: z.boolean() });
