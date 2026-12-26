import "server-only";
import { configApi } from "@/features/collections/config/api";
import { lookupApi } from "@/features/collections/service/api";
import type { PaymentRequestRow, ReceiptRow } from "@/features/collections/service/model";
import { financeReportsApi } from "@/features/finance/service/api";
import type { EntryRow } from "@/features/finance/service/model";
import { payoutLookupApi } from "@/features/payouts/service/api";
import { defaultPayoutQuery, type PayoutRow } from "@/features/payouts/service/model";
import type { DetectedSearch } from "./detect";
import type { SearchResultView } from "./model";

/*
 * Global search (spec X-03) has no owning service of its own: it fans out to one real read per
 * detected kind, on whichever of collection-service, payout-service and finance-service the
 * caller may view, and merges what comes back. A service that errors loses only its own results
 * (Promise.allSettled), never the rest of the search.
 *
 * REFERENCE has no standalone endpoint in collection-service (its PaymentReference report never
 * grew a controller): a reference code lives on the payment request it was generated for, so it
 * is answered by filtering payment requests on `referenceCode` and shown as a payment request.
 */

const LIMIT = 5;

function fromPaymentRequest(row: PaymentRequestRow): SearchResultView {
  return {
    kind: "PAYMENT_REQUEST",
    id: row.publicId,
    title: row.merchantTransactionReference || row.referenceCode || row.publicId,
    subtitle: [row.merchantTradingName ?? row.merchantCode, row.serviceCode]
      .filter(Boolean)
      .join(" · "),
    status: row.status,
    amount: row.amount,
    currency: row.currencyCode,
    occurredAt: row.createdAt,
  };
}

function fromReceipt(row: ReceiptRow): SearchResultView {
  return {
    kind: "RECEIVED_PAYMENT",
    id: row.publicId,
    title: row.providerTransactionId || row.publicId,
    subtitle: [
      row.merchantTradingName ?? row.merchantCode,
      row.shortcode ? `Paybill ${row.shortcode}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    status: row.status,
    amount: row.amount,
    currency: row.currencyCode,
    occurredAt: row.receivedAt,
  };
}

function fromPayout(row: PayoutRow): SearchResultView {
  return {
    kind: "PAYOUT",
    id: row.payoutId,
    title: row.merchantTransactionId || row.reference || row.payoutId,
    subtitle: [row.merchantTradingName ?? row.merchantCode, row.recipientName]
      .filter(Boolean)
      .join(" · "),
    status: row.status,
    amount: row.amount,
    currency: row.currency,
    occurredAt: row.createdAt,
  };
}

function fromEntry(row: EntryRow): SearchResultView {
  return {
    kind: "LEDGER_ENTRY",
    id: String(row.journalEntryId),
    title: `LE-${row.journalEntryId}`,
    subtitle: [row.entryType, row.description].filter(Boolean).join(" · "),
    status: null,
    amount: row.totalAmount,
    currency: row.currency,
    occurredAt: row.createdAt,
  };
}

async function requestsBy(
  param: "referenceCode" | "merchantTransactionReference" | "msisdn",
  value: string
): Promise<SearchResultView[]> {
  const result = await (
    await lookupApi()
  ).list("requests", { [param]: value, page: "0", size: String(LIMIT) });
  return result.ok
    ? result.data.records.map((item) => fromPaymentRequest(item.row as PaymentRequestRow))
    : [];
}

async function receiptsBy(
  param: "providerTransactionId" | "msisdn",
  value: string
): Promise<SearchResultView[]> {
  const result = await (
    await lookupApi()
  ).list("receipts", { [param]: value, page: "0", size: String(LIMIT) });
  return result.ok ? result.data.records.map((item) => fromReceipt(item.row as ReceiptRow)) : [];
}

async function recordById(
  source: "requests" | "receipts",
  publicId: string
): Promise<SearchResultView[]> {
  const result = await (await lookupApi()).record(source, publicId);
  if (!result.ok) return [];
  return [
    source === "requests"
      ? fromPaymentRequest(result.data.row.row as PaymentRequestRow)
      : fromReceipt(result.data.row.row as ReceiptRow),
  ];
}

async function payoutsByReference(value: string): Promise<SearchResultView[]> {
  const result = await (
    await payoutLookupApi()
  ).list({ ...defaultPayoutQuery(), merchantTransactionId: value, size: LIMIT });
  return result.ok ? result.data.records.map(fromPayout) : [];
}

async function payoutById(publicId: string): Promise<SearchResultView[]> {
  const result = await (await payoutLookupApi()).payout(publicId);
  return result.ok ? [fromPayout(result.data.row)] : [];
}

async function merchantsBy(query: string): Promise<SearchResultView[]> {
  const result = await (
    await configApi("collection")
  ).merchants({ search: query, merchantCode: "", identityStatus: "", page: 1 }, LIMIT);
  return result.ok
    ? result.data.records.map((row) => ({
        kind: "MERCHANT",
        id: String(row.id),
        title: row.tradingName,
        subtitle: [row.merchantCode, row.email].filter(Boolean).join(" · "),
        status: row.identityStatus,
        amount: null,
        currency: null,
        occurredAt: row.createdAt,
      }))
    : [];
}

async function ledgerEntry(idText: string): Promise<SearchResultView[]> {
  const id = Number(idText);
  if (!Number.isSafeInteger(id) || id < 1) return [];
  const result = await (await financeReportsApi()).entry(id);
  return result.ok ? [fromEntry(result.data.entry)] : [];
}

/** Which services the caller may read; a kind with no permission is never sent. */
export interface SearchPermissions {
  merchant: boolean;
  collection: boolean;
  payout: boolean;
  ledger: boolean;
}

/** Fans out to the services that answer each detected kind, for the permissions the caller holds. */
export async function runSearch(
  detected: DetectedSearch,
  can: SearchPermissions
): Promise<SearchResultView[]> {
  const { kinds, query: text, reference, phone } = detected;
  const tasks: Promise<SearchResultView[]>[] = [];

  if (can.merchant && kinds.includes("MERCHANT") && text) tasks.push(merchantsBy(text));

  if (can.collection) {
    if (kinds.includes("REFERENCE") && reference)
      tasks.push(requestsBy("referenceCode", reference));
    if (kinds.includes("CLIENT_REFERENCE") && text)
      tasks.push(requestsBy("merchantTransactionReference", text));
    if (kinds.includes("RECEIPT") && text) tasks.push(receiptsBy("providerTransactionId", text));
    if (kinds.includes("PHONE") && phone) {
      tasks.push(requestsBy("msisdn", phone));
      tasks.push(receiptsBy("msisdn", phone));
    }
    if (kinds.includes("PUBLIC_ID") && text) {
      tasks.push(recordById("requests", text));
      tasks.push(recordById("receipts", text));
    }
  }

  if (can.payout) {
    if (kinds.includes("CLIENT_REFERENCE") && text) tasks.push(payoutsByReference(text));
    if (kinds.includes("PUBLIC_ID") && text) tasks.push(payoutById(text));
  }

  if (can.ledger && kinds.includes("LEDGER_ENTRY") && text) tasks.push(ledgerEntry(text));

  const settled = await Promise.allSettled(tasks);
  return settled.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
}
