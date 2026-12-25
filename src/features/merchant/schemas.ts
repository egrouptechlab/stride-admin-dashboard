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
  payoutAccountIdentifier: text,
  serviceCode: text,
  payoutAccountName: text,
  providerName: text,
  amount,
  currency: z.string(),
  customerCharges: amount,
  merchantCharges: amount,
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
 * What `POST /payouts` answers with: payout-service's PayoutRequestResponse shape, forwarded by
 * Finance's MerchantPayoutController verbatim — raw JSON, no envelope, win or lose.
 */
export const merchantPayoutSubmitSchema = z.object({
  payoutId: z.string(),
  merchantTransactionId: z.string(),
  status: z.string(),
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
