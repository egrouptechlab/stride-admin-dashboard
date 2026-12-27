import { z } from "zod";

/*
 * The merchant portal's own reads: stride-finance-service's MerchantBalanceController
 * (`GET /balance`, enveloped like every finance-service response), stride-payout-service's
 * PayoutRequestController (`GET /payout`, a raw PageResponse: no envelope), and
 * stride-collection-service's ReceivedPaymentLookupController (`GET /payments/c2b`, enveloped).
 * Amounts arrive as exact decimal strings (see `parseExactJson` in the transport).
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

export const merchantBalanceSchema = z.object({
  currencyCode: z.string(),
  available: amount,
  reserved: amount,
});

export const merchantPayoutRowSchema = z.object({
  payoutId: z.string(),
  merchantTransactionId: text,
  status: z.string(),
  statusDescription: text,
  destinationType: text,
  destinationAccount: text,
  /**
   * What the merchant gave as the receiver's name at submission. Initiate payout always asks for
   * it now; a payout made before that change may still have it blank outside bank/I&M.
   */
  recipientName: text,
  /** The receiver's name as the provider itself confirmed it on settlement; null until then. */
  verifiedName: text,
  payoutAccountIdentifier: text,
  serviceCode: text,
  payoutAccountName: text,
  providerName: text,
  amount,
  currency: z.string(),
  customerCharges: amount,
  merchantCharges: amount,
  /** Always set, unlike `submittedAt`, which stays null for a payout that never reached the provider. */
  createdAt: text,
  submittedAt: text,
  completedAt: text,
});

/** payout-service's own page shape (page/size/totalElements/totalPages): not finance's envelope. */
export const merchantPayoutPageSchema = z.object({
  content: z.array(merchantPayoutRowSchema),
  page: z.number(),
  size: z.number(),
  totalElements: z.number(),
  totalPages: z.number(),
});

export const merchantReceiptRowSchema = z.object({
  publicId: z.string(),
  providerTransactionId: text,
  amount,
  totalCharges: amount,
  netAmount: amount,
  status: z.string(),
  statusDescription: text,
  receivedAt: text,
  /** When collection-service recorded the receipt; `receivedAt` is the provider's own time. */
  createdAt: text,
  allocatedAt: text,
  allocationMethod: text,
  paymentRequestPublicId: text,
  referenceCode: text,
  merchantBillRef: text,
  serviceCode: text,
  collectionAccountName: text,
  shortcode: text,
  providerName: text,
  currencyCode: z.string(),
  /** The first name on the paybill's C2B confirmation; collection-service's `payerName`. */
  payerName: text,
  /** Collection-service's own masked number (`254712***678`); never the raw one. */
  payerMsisdnMasked: text,
});

/** collection-service's own page shape (records/pageNumber/pageSize/totalRecords/totalPages). */
export const merchantReceiptPageSchema = z.object({
  records: z.array(merchantReceiptRowSchema),
  pageNumber: z.number(),
  pageSize: z.number(),
  totalRecords: z.number(),
  totalPages: z.number(),
});

/** One of the merchant's own assigned payout sources (payout-service's `GET /payout/accounts`). */
export const merchantPayoutAccountSchema = z.object({
  payoutAccountId: z.number(),
  accountType: z.string(),
  identifier: z.string(),
  name: z.string(),
  currencyCode: z.string(),
  providerCode: z.string(),
  providerName: z.string(),
  accountStatus: z.string(),
  assignmentStatus: z.string(),
});

/**
 * One of the merchant's own payout services (payout-service's `GET /payout/services`): its own
 * `merchant_service` row, separate from collection-service's `merchantServiceSchema` above even
 * though the shape matches - a payout and a collection are never required to share a service code.
 */
export const merchantPayoutServiceSchema = z.object({
  serviceCode: z.string(),
  minAmount: amount,
  maxAmount: amount,
  status: z.string(),
});

/** One of the merchant's own services (collection-service's `GET /charge/services`). */
export const merchantServiceSchema = z.object({
  serviceCode: z.string(),
  minAmount: amount,
  maxAmount: amount,
  status: z.string(),
});

/**
 * One of the merchant's own paybill/till links (collection-service's `GET /charge/accounts`).
 * Not filtered by service code: a merchant's links are its own, independent of which service a
 * request is for.
 */
export const merchantCollectionAccountSchema = z.object({
  collectionAccountId: z.number(),
  shortcode: z.string(),
  accountName: z.string(),
  accountType: z.string(),
  providerCode: z.string(),
  providerName: z.string(),
  currencyCode: z.string(),
  status: z.string(),
  accountStatus: z.string(),
});

/**
 * What `POST /payouts` answers with: payout-service's PayoutRequestResponse shape, forwarded by
 * Finance's MerchantPayoutController verbatim — raw JSON, no envelope, win or lose.
 */
export const merchantPayoutSubmitSchema = z.object({
  payoutId: z.string(),
  merchantTransactionId: z.string(),
  status: z.string(),
});

/**
 * What `POST /collections/push` answers with: collection-service's `PaymentRequestResponseDto`,
 * forwarded by Finance's `MerchantCollectionPushController` verbatim — raw JSON, no envelope, win
 * or lose. `customerAmount` includes `customerCharges`; neither is computed here (rule 6).
 */
export const merchantCollectionPushSchema = z.object({
  publicId: z.string(),
  status: z.string(),
  amount,
  customerCharges: amount,
  customerAmount: amount,
  referenceCode: text,
});

/** One charge line applied to a payout at creation (payout-service's `GET /payout/{id}/charges`). */
export const merchantPayoutChargeSchema = z.object({
  chargeTypeCode: z.string(),
  chargeTypeName: text,
  baseAmount: amount,
  amount,
  paidBy: z.string(),
  ledgerAccountCode: text,
});
