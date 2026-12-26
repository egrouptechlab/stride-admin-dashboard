import { z } from "zod";
import { MAX_SERVICE_PAGE_SIZE, PAYMENT_MODES } from "./model";

/*
 * collection-service's response shapes (ResponseDto / ErrorResponseDto, PaginatedResponseDto and
 * the two summary DTOs). Statuses parse as plain strings so a new service value never breaks the
 * page; amounts arrive as exact decimal strings (see `parseExactJson` in api.ts).
 */

const text = z
  .string()
  .nullable()
  .optional()
  .transform((value) => value ?? null);
const amount = z
  .string()
  .regex(/^-?\d+(?:\.\d+)?$/)
  .nullable()
  .optional()
  .transform((value) => value ?? null);

export const paymentRequestRowSchema = z.object({
  publicId: z.string(),
  merchantTransactionReference: text,
  referenceCode: text,
  status: z.string(),
  paymentMode: text,
  pushStatus: text,
  amount,
  customerCharges: amount,
  customerAmount: amount,
  resultDescription: text,
  statusDescription: text,
  description: text,
  createdAt: text,
  completedAt: text,
  // Who and where, added by the service on 2026-11-30; absent on older builds, so optional.
  merchantTradingName: text,
  merchantCode: text,
  serviceCode: text,
  collectionAccountName: text,
  shortcode: text,
  providerName: text,
  currencyCode: text,
  // The number the request was sent to; /reports only, added by the service on 2026-12-02.
  payerMsisdn: text,
});

export const receiptRowSchema = z.object({
  publicId: z.string(),
  providerTransactionId: text,
  amount,
  totalCharges: amount,
  netAmount: amount,
  status: z.string(),
  statusDescription: text,
  receivedAt: text,
  // When collection-service recorded it; added on 2026-12-02.
  createdAt: text,
  allocatedAt: text,
  paymentRequestPublicId: text,
  referenceCode: text,
  allocationMethod: text,
  // Who paid (/reports only, 2026-12-02): null when the provider sent a hashed number.
  payerMsisdn: text,
  // Where the number came from: PROVIDER or PAYMENT_REQUEST (the matched request's number).
  payerMsisdnSource: text,
  payerFirstName: text,
  // The matched payment request; all null when none matched.
  // The account reference the payer keyed in, as the merchant knows it (merchant_bill_ref).
  merchantBillRef: text,
  paymentRequestReferenceCode: text,
  paymentRequestMerchantTransactionReference: text,
  paymentRequestStatus: text,
  paymentRequestAmount: amount,
  paymentRequestCreatedAt: text,
  merchantTradingName: text,
  merchantCode: text,
  serviceCode: text,
  collectionAccountName: text,
  shortcode: text,
  providerName: text,
  currencyCode: text,
});

/** One row of `GET /reports/payment-request-charges`: a fee priced on a payment request. */
export const chargeReportRowSchema = z.object({
  paymentRequestPublicId: z.string(),
  merchantTransactionReference: text,
  requestStatus: z.string(),
  merchantTradingName: text,
  merchantCode: text,
  serviceCode: text,
  chargeTypeCode: text,
  chargeTypeName: text,
  feePlanCode: text,
  feePlanName: text,
  paidBy: text,
  baseAmount: amount,
  amount,
  payeeRef: text,
  ledgerAccountCode: text,
  currencyCode: text,
  createdAt: text,
});

/** The charge report's page: the usual envelope plus the amount summed per currency. */
export const chargeReportPageSchema = z.object({
  records: z.array(chargeReportRowSchema),
  pageNumber: z.number().int(),
  pageSize: z.number().int(),
  totalRecords: z.number().int(),
  totalPages: z.number().int(),
  totals: z.array(z.object({ currencyCode: z.string(), totalAmount: amount })).default([]),
});

export const pageSchema = z.object({
  records: z.array(z.unknown()),
  pageNumber: z.number().int(),
  pageSize: z.number().int(),
  totalRecords: z.number().int(),
  totalPages: z.number().int(),
});

/** The success envelope; `payload` is checked by the caller. */
export const envelopeSchema = z.object({
  success: z.boolean().optional(),
  message: z.string().nullable().optional(),
  payload: z.unknown(),
});

/** The error envelope, read leniently: any of it may be missing from a proxy's error page. */
export const errorEnvelopeSchema = z.object({
  message: z.string().nullable().optional(),
  errorCode: z.string().nullable().optional(),
});

const day = z.string().regex(/^(?:\d{4}-\d{2}-\d{2})?$/, "Use a date");

/** The page's filters, as the browser sends them to the read action. */
export const lookupQuerySchema = z
  .object({
    source: z.enum(["requests", "receipts"]),
    fromDay: day,
    toDay: day,
    status: z.string().regex(/^[A-Z_]{0,40}$/),
    paymentMode: z.union([z.literal(""), z.enum(PAYMENT_MODES)]),
    shortcode: z
      .string()
      .trim()
      .regex(/^\d{0,12}$/, "Paybill numbers are digits"),
    collectionAccountId: z.string().regex(/^\d{0,19}$/, "Choose a paybill from the list"),
    msisdn: z
      .string()
      .trim()
      .regex(/^[\d +()-]{0,20}$/, "Phone numbers are digits"),
    search: z.string().trim().max(64),
    page: z.number().int().min(1).max(100_000),
    pageSize: z.number().int().min(1).max(MAX_SERVICE_PAGE_SIZE),
  })
  .refine((query) => !query.fromDay || !query.toDay || query.toDay >= query.fromDay, {
    message: "The range ends before it starts",
    path: ["toDay"],
  });

/** The charge report's filters, as the browser sends them to the read action. */
export const chargeReportQuerySchema = z
  .object({
    fromDay: day,
    toDay: day,
    merchantId: z.string().regex(/^\d{0,19}$/, "Choose a merchant from the list"),
    chargeTypeId: z.string().regex(/^\d{0,19}$/, "Choose a charge type from the list"),
    paidBy: z.enum(["", "CUSTOMER", "MERCHANT"]),
    requestStatus: z.string().regex(/^[A-Z_]{0,40}$/),
    page: z.number().int().min(1).max(100_000),
    pageSize: z.number().int().min(1).max(MAX_SERVICE_PAGE_SIZE),
  })
  .refine((query) => !query.fromDay || !query.toDay || query.toDay >= query.fromDay, {
    message: "The range ends before it starts",
    path: ["toDay"],
  });

/** The message report's filters, as the browser sends them to the read action. */
export const messageQuerySchema = z
  .object({
    fromDay: day,
    toDay: day,
    collectionAccountId: z.string().regex(/^\d{0,19}$/, "Choose a paybill from the list"),
    stage: z.enum(["", "VALIDATION", "CONFIRMATION"]),
    decision: z.enum(["", "ACCEPTED", "SUSPENSE"]),
    reasonCode: z.string().regex(/^[A-Z_]{0,40}$/),
    search: z.string().trim().max(64),
    page: z.number().int().min(1).max(100_000),
    pageSize: z.number().int().min(1).max(MAX_SERVICE_PAGE_SIZE),
  })
  .refine((query) => !query.fromDay || !query.toDay || query.toDay >= query.fromDay, {
    message: "The range ends before it starts",
    path: ["toDay"],
  });

export const messageRowSchema = z.object({
  id: z.number().int(),
  collectionAccountId: z.number().int(),
  shortcode: z.string(),
  paybillName: text,
  stage: z.string(),
  providerTransactionId: z.string(),
  amount,
  billRef: text,
  payerMsisdn: text,
  payerFirstName: text,
  providerTime: text,
  decision: z.string(),
  reasonCode: text,
  createdAt: z.string(),
});

/** The webhook report's filters, as the browser sends them to the read action. */
export const webhookQuerySchema = z
  .object({
    fromDay: day,
    toDay: day,
    merchantId: z.string().regex(/^\d{0,19}$/, "Choose a merchant from the list"),
    status: z.enum(["", "PENDING", "FAILED", "DEAD", "DELIVERED"]),
    eventType: z.string().regex(/^[A-Z_]{0,40}$/),
    search: z.string().trim().max(64),
    page: z.number().int().min(1).max(100_000),
    pageSize: z.number().int().min(1).max(MAX_SERVICE_PAGE_SIZE),
  })
  .refine((query) => !query.fromDay || !query.toDay || query.toDay >= query.fromDay, {
    message: "The range ends before it starts",
    path: ["toDay"],
  });

export const webhookRowSchema = z.object({
  id: z.number().int(),
  merchantId: z.number().int(),
  merchantTradingName: text,
  eventType: z.string(),
  idempotencyKey: z.string(),
  paymentRequestId: z
    .number()
    .int()
    .nullish()
    .transform((value) => value ?? null),
  receivedPaymentId: z
    .number()
    .int()
    .nullish()
    .transform((value) => value ?? null),
  status: z.string(),
  statusDescription: text,
  nextAttemptAt: text,
  attemptCount: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const webhookAttemptSchema = z.object({
  attemptNo: z.number().int(),
  httpStatus: z
    .number()
    .int()
    .nullish()
    .transform((value) => value ?? null),
  responseMs: z
    .number()
    .int()
    .nullish()
    .transform((value) => value ?? null),
  errorMessage: text,
  createdAt: z.string(),
});

export const webhookDetailSchema = z.object({
  row: webhookRowSchema,
  payload: z.string(),
  attempts: z.array(webhookAttemptSchema),
});

/** The suspense case report's filters, as the browser sends them to the read action. */
export const suspenseCaseQuerySchema = z.object({
  status: z.enum(["", "OPEN", "PENDING_APPROVAL", "REVERSAL_PENDING", "CLOSED"]),
  proposedBy: z.string().regex(/^\d{0,19}$/, "Use a user id"),
  page: z.number().int().min(1).max(100_000),
  pageSize: z.number().int().min(1).max(MAX_SERVICE_PAGE_SIZE),
});

const nullableNumber = z
  .number()
  .int()
  .nullish()
  .transform((value) => value ?? null);

export const suspenseCaseRowSchema = z.object({
  caseId: z.number().int(),
  receiptPublicId: z.string(),
  providerTransactionId: z.string(),
  amount,
  shortcode: z.string(),
  receivedAt: z.string(),
  reasonCode: z.string(),
  status: z.string(),
  statusDescription: text,
  proposalNote: text,
  proposedAction: text,
  proposedPaymentRequestId: nullableNumber,
  proposedMerchantServiceId: nullableNumber,
  proposedBy: nullableNumber,
  proposedAt: text,
  resolution: text,
  resolvedBy: nullableNumber,
  resolvedAt: text,
  reversalPayoutReference: text,
  createdAt: z.string(),
  paybillName: text,
  proposedPaymentRequestPublicId: text,
  proposedMerchantTransactionReference: text,
  proposedServiceCode: text,
  proposedMerchantTradingName: text,
  proposedMerchantCode: text,
});

/** A maker's proposal, as the browser sends it to the propose action. */
export const suspenseProposalInputSchema = z
  .object({
    receiptPublicId: z.uuid(),
    action: z.enum(["ALLOCATE_TO_REQUEST", "ALLOCATE_TO_SERVICE", "REVERSE"]),
    paymentRequestId: z.number().int().positive().optional(),
    merchantServiceId: z.number().int().positive().optional(),
    note: z.string().trim().max(200).optional(),
  })
  .refine(
    (value) => value.action !== "ALLOCATE_TO_REQUEST" || value.paymentRequestId !== undefined,
    {
      message: "Choose a payment request",
      path: ["paymentRequestId"],
    }
  )
  .refine(
    (value) => value.action !== "ALLOCATE_TO_SERVICE" || value.merchantServiceId !== undefined,
    {
      message: "Choose a merchant service",
      path: ["merchantServiceId"],
    }
  );

export const suspenseCaseIdSchema = z.number().int().positive();

export const suspenseRejectInputSchema = z.object({
  caseId: suspenseCaseIdSchema,
  reason: z.string().trim().min(3, "Say why, for the next maker").max(200),
});

export const suspenseCaseResultSchema = z.object({
  caseId: z.number().int(),
  reasonCode: z.string(),
  status: z.string(),
  statusDescription: text,
  proposalNote: text,
  proposedAction: text,
  proposedBy: nullableNumber,
  proposedAt: text,
  resolution: text,
  resolvedBy: nullableNumber,
  resolvedAt: text,
});

const id = z.number().int();
const exact = z
  .string()
  .regex(/^-?\d+(?:\.\d+)?$/)
  .nullish()
  .transform((value) => value ?? null);

export const feePlanSchema = z.object({
  id,
  code: z.string(),
  name: z.string(),
  currencyId: id.nullish().transform((value) => value ?? null),
  status: z.string(),
  statusDescription: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  createdAt: text,
  updatedAt: text,
});

export const feePlanTierSchema = z.object({
  id,
  feePlanId: id,
  feeType: z.string(),
  minAmount: exact,
  maxAmount: exact,
  fixedFee: exact,
  feePercent: exact,
  minFee: exact,
  maxFee: exact,
  createdAt: text,
  updatedAt: text,
});

export const currencySchema = z.object({
  id,
  currencyCode: z.string(),
  name: z.string().nullish(),
  deleted: z.boolean().optional(),
  createdAt: text,
  updatedAt: text,
});

export const countrySchema = z.object({
  id,
  countryCode: z.string(),
  alpha3Code: z.string().nullish(),
  name: z.string().nullish(),
  dialCode: z.string().nullish(),
  enabled: z.boolean().optional(),
  createdAt: text,
  updatedAt: text,
});

export const chargeTypeSchema = z.object({
  id,
  code: z.string(),
  name: z.string().nullish(),
  category: z.string().nullish(),
  ledgerAccountCode: z.string().nullish(),
  calculationBase: z.string().nullish(),
  baseChargeTypeId: z.number().int().nullish(),
  mandatory: z.boolean().optional(),
  sortOrder: z.number().int().nullish(),
  status: z.string(),
  createdAt: text,
  updatedAt: text,
  defaultFeePlanId: id.nullish().transform((value) => value ?? null),
  defaultPaidBy: text,
});
