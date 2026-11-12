import { PERMISSIONS as P } from "../../auth/catalog";
import { hasAnyPermission } from "../../auth/grants";
import { detectSearch } from "@/features/search/detect";
import { type MockContext } from "../context";
import { envelope, invalid } from "../core";
import { merchantCodeOf } from "../merchant-state";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore } from "@/types/db";

/** One search hit, as the contract's Search section shapes it. */
interface SearchResult {
  kind:
    "MERCHANT" | "REFERENCE" | "PAYMENT_REQUEST" | "RECEIVED_PAYMENT" | "PAYOUT" | "LEDGER_ENTRY";
  id: string;
  title: string;
  subtitle: string;
  status: string | null;
  amount: string | null;
  currency: string | null;
  occurred_at: string | null;
}

const MAX_RESULTS = 20;

/** Who may see each kind of result; merchants show to every team (spec ONB-02). */
const VIEWERS: Record<SearchResult["kind"], readonly string[]> = {
  MERCHANT: [P.merchantView, P.collectionView, P.payoutView, P.ledgerView],
  REFERENCE: [P.collectionView],
  PAYMENT_REQUEST: [P.collectionView],
  RECEIVED_PAYMENT: [P.collectionView],
  PAYOUT: [P.payoutView],
  LEDGER_ENTRY: [P.ledgerView],
};

const same = (a: string | null, b: string) => a !== null && a.toLowerCase() === b.toLowerCase();
const grouped = (code: string) => code.replace(/\B(?=(\d{3})+$)/g, " ");
const merchantName = (store: MockStore, id: number | null) =>
  id === null
    ? "Not allocated"
    : (store.organisation.find((row) => row.id === id)?.trading_name ?? "Unknown merchant");
const shortcode = (store: MockStore, accountId: number) =>
  store.collection_account.find((row) => row.id === accountId)?.shortcode ?? "—";
const serviceCode = (store: MockStore, serviceId: number) =>
  store.merchant_service.find((row) => row.id === serviceId)?.service_code ?? "—";

/**
 * `POST /search` (contract → Search): detects what was typed, searches the matching records and
 * returns only kinds the caller may view. Phone numbers are matched on the stored E.164 digits
 * (the services' HMAC in real life) and only ever returned masked.
 */
export function handleSearch(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { request, store, url, grants } = ctx;
  if (url.pathname !== "/search") return undefined;
  if (request.method !== "POST") return envelope(422);
  const query = (request.body as { query?: unknown } | null)?.query;
  if (typeof query !== "string" || query.length > 100)
    return invalid([{ field: "query", message: "Enter up to 100 characters" }]);
  const detected = detectSearch(query);
  if (detected.invalidReference)
    return envelope(200, { detected: ["INVALID_REFERENCE"], results: [] }, "Invalid reference");

  const found: SearchResult[] = [];
  const text = detected.query ?? query.trim();
  for (const kind of detected.kinds) {
    if (kind === "REFERENCE")
      for (const row of store.payment_reference.filter(
        (ref) => ref.reference_code === detected.reference
      ))
        found.push({
          kind: "REFERENCE",
          id: String(row.id),
          title: grouped(row.reference_code),
          subtitle: `${merchantName(store, row.organisation_id)} · ${serviceCode(store, row.merchant_service_id)} · Paybill ${shortcode(store, row.collection_account_id)}`,
          status: row.status,
          amount: null,
          currency: null,
          occurred_at: row.created_at,
        });
    if (kind === "PHONE" || kind === "CLIENT_REFERENCE" || kind === "PUBLIC_ID")
      for (const row of store.payment_request)
        if (
          (kind === "PHONE" && row.payer_msisdn === detected.phone) ||
          (kind === "CLIENT_REFERENCE" && same(row.merchant_transaction_id, text)) ||
          (kind === "PUBLIC_ID" && row.public_id === text)
        )
          found.push({
            kind: "PAYMENT_REQUEST",
            id: row.public_id,
            title: row.merchant_transaction_id,
            subtitle: `${merchantName(store, row.organisation_id)} · Payer ${row.payer_msisdn_masked}`,
            status: row.status,
            amount: row.amount,
            currency: row.currency,
            occurred_at: row.created_at,
          });
    if (kind === "PHONE" || kind === "RECEIPT")
      for (const row of store.received_payment)
        if (
          (kind === "PHONE" && row.payer_msisdn === detected.phone) ||
          (kind === "RECEIPT" && row.provider_transaction_id === text)
        )
          found.push({
            kind: "RECEIVED_PAYMENT",
            id: row.public_id,
            title: row.provider_transaction_id,
            subtitle: `${merchantName(store, row.organisation_id)} · Paybill ${shortcode(store, row.collection_account_id)} · Payer ${row.payer_msisdn_masked}`,
            status: row.status,
            amount: row.amount,
            currency: row.currency,
            occurred_at: row.received_at,
          });
    if (
      kind === "PHONE" ||
      kind === "RECEIPT" ||
      kind === "CLIENT_REFERENCE" ||
      kind === "PUBLIC_ID"
    )
      for (const row of store.payout)
        if (
          (kind === "PHONE" && row.msisdn === detected.phone) ||
          (kind === "RECEIPT" &&
            store.payout_attempt.some(
              (attempt) => attempt.payout_id === row.id && attempt.provider_transaction_id === text
            )) ||
          (kind === "CLIENT_REFERENCE" && same(row.client_reference, text)) ||
          (kind === "PUBLIC_ID" && row.public_id === text)
        )
          found.push({
            kind: "PAYOUT",
            id: row.public_id,
            title: row.client_reference,
            subtitle: `${merchantName(store, row.organisation_id)} → ${row.recipient_name} · ${row.destination_masked}`,
            status: row.status,
            amount: row.amount,
            currency: row.currency,
            occurred_at: row.created_at,
          });
    if (kind === "LEDGER_ENTRY")
      for (const row of store.ledger_entry.filter(
        (entry) => String(entry.ledger_entry_id) === text
      ))
        found.push({
          kind: "LEDGER_ENTRY",
          id: String(row.ledger_entry_id),
          title: `LE-${row.ledger_entry_id}`,
          subtitle: `${row.entry_type} · ${row.description}`,
          status: null,
          amount: row.amount,
          currency: row.currency,
          occurred_at: row.created_at,
        });
    if (kind === "MERCHANT") {
      const needle = text.toLowerCase();
      for (const row of store.organisation)
        if (
          !row.is_deleted &&
          (row.legal_name.toLowerCase().includes(needle) ||
            row.trading_name.toLowerCase().includes(needle) ||
            same(row.registration_number, text) ||
            same(merchantCodeOf(store, row.id), text))
        )
          found.push({
            kind: "MERCHANT",
            id: String(row.id),
            title: row.trading_name,
            subtitle: [row.legal_name, merchantCodeOf(store, row.id), row.registration_number]
              .filter(Boolean)
              .join(" · "),
            status: row.status,
            amount: null,
            currency: null,
            occurred_at: row.created_at,
          });
    }
  }
  const seen = new Set<string>();
  const results = found
    .filter((result) => hasAnyPermission(grants, VIEWERS[result.kind]))
    .filter((result) => {
      const key = `${result.kind}:${result.id}`;
      return seen.has(key) ? false : (seen.add(key), true);
    })
    .slice(0, MAX_RESULTS);
  return envelope(200, { detected: detected.kinds, results });
}
