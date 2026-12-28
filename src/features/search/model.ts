/** View models and labels for global search (spec X-03), shared by server and client code. */
import type { SearchKind } from "./detect";

export type ResultKind =
  "MERCHANT" | "REFERENCE" | "PAYMENT_REQUEST" | "RECEIVED_PAYMENT" | "PAYOUT" | "LEDGER_ENTRY";

export interface SearchResultView {
  kind: string;
  id: string;
  title: string;
  subtitle: string;
  status: string | null;
  /** Whole units as a decimal string, with its currency. */
  amount: string | null;
  currency: string | null;
  occurredAt: string | null;
  /** The record's page, once its feature is built. */
  href?: string;
}

export interface SearchOutcome {
  /** What the search looked for, most specific first. */
  detected: SearchKind[];
  /** True when 9–11 digits failed the Damm check and nothing was searched. */
  invalidReference: boolean;
  results: SearchResultView[];
}

/** What each detected kind is called on screen ("Searched: Phone number"). */
export const DETECTED_LABELS: Record<SearchKind, string> = {
  REFERENCE: "Reference code",
  PHONE: "Phone number",
  RECEIPT: "Provider receipt",
  PUBLIC_ID: "Public id",
  LEDGER_ENTRY: "Ledger entry",
  MERCHANT: "Merchant",
  CLIENT_REFERENCE: "Client reference",
};

/** Result groups, in the order the panel lists them. */
export const RESULT_GROUPS: readonly { kind: ResultKind; label: string }[] = [
  { kind: "MERCHANT", label: "Merchants" },
  { kind: "REFERENCE", label: "References" },
  { kind: "PAYMENT_REQUEST", label: "Payment requests" },
  { kind: "RECEIVED_PAYMENT", label: "Received payments" },
  { kind: "PAYOUT", label: "Payouts" },
  { kind: "LEDGER_ENTRY", label: "Ledger entries" },
];

/**
 * The page each kind of result opens, and the permission that page needs: a result links only for
 * users who can open it. Brief 02 adds payments and references (COL-01, COL-02), 03 payouts
 * (PAY-01), 04 entries (FIN-02).
 */
export const RESULT_PAGES: Partial<
  Record<ResultKind, { href: (id: string) => string; permission: string }>
> = {
  MERCHANT: { href: (id) => `/onboarding/merchants/${id}`, permission: "backoffice.merchant.view" },
  PAYMENT_REQUEST: {
    href: (id) => `/collections/requests/${encodeURIComponent(id)}`,
    permission: "backoffice.collection.view",
  },
  RECEIVED_PAYMENT: {
    href: (id) => `/collections/payments/${encodeURIComponent(id)}`,
    permission: "backoffice.collection.view",
  },
  LEDGER_ENTRY: {
    href: (id) => `/finance/entries/${encodeURIComponent(id)}`,
    permission: "backoffice.ledger.view",
  },
  PAYOUT: {
    href: (id) => `/payouts/list/${encodeURIComponent(id)}`,
    permission: "backoffice.payout.view",
  },
};
