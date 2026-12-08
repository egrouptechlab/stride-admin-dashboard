import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope, pageOf, pageParams } from "../core";
import { accountView as fundingAccountView } from "./payout-helpers";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, ReceivedPaymentRow } from "@/types/db";

// `/ledger/reconciliation` (contract → Reconciliation, FIN-04). Four read-only checks, each listing
// its breaks with both sides. A break is fixed at its source or by an adjustment, never here.

export const CHECKS = ["collections", "suspense", "payout-holds", "float"] as const;
type Check = (typeof CHECKS)[number];
type Row = Record<string, unknown> & { kind: string; sort: string };
type Result = { rows: Row[]; posting: number; compared: number };

const MINUTE = 60_000;
const POSTING_GRACE = 15 * MINUTE;
const EAT = 3 * 3_600_000;
const ENDED = new Set(["SUCCESS", "FAILED", "CANCELLED", "RETURNED"]);
const ZERO = BigInt(0);
const HUNDRED = BigInt(100);

const eatDay = (at: string) => new Date(Date.parse(at) + EAT).toISOString().slice(0, 10);
const sum = (values: string[]) => values.reduce((total, value) => total + BigInt(value), ZERO);

/** A decimal string (whole units, maybe cents) as cents, exactly. */
function cents(value: string) {
  const [, sign, whole, fraction = ""] = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value)!;
  const amount = BigInt(whole) * HUNDRED + BigInt(fraction.padEnd(2, "0"));
  return sign ? -amount : amount;
}
/** Cents back to a decimal string: "1200" or "-3859999.75". */
function decimal(amount: bigint) {
  const negative = amount < ZERO;
  const abs = negative ? -amount : amount;
  const fraction = abs % HUNDRED;
  const text =
    fraction === ZERO
      ? `${abs / HUNDRED}`
      : `${abs / HUNDRED}.${String(fraction).padStart(2, "0")}`;
  return negative ? `-${text}` : text;
}

const paybillRef = (store: MockStore, id: number) => ({
  id,
  shortcode: store.collection_account.find((row) => row.id === id)?.shortcode ?? "—",
});
const accountOf = (store: MockStore, type: string, ownerId: number) =>
  store.ledger_account.find((row) => row.account_type === type && row.owner_id === ownerId);

function collections(store: MockStore, from: number, to: number, now: number): Result {
  const inPeriod = (at: string) => Date.parse(at) >= from && Date.parse(at) < to;
  const payments = store.received_payment.filter((row) => inPeriod(row.received_at));
  const rows: Row[] = [];
  let posting = 0;
  const paymentView = (row: ReceivedPaymentRow) => ({
    public_id: row.public_id,
    receipt: row.provider_transaction_id,
    amount: row.amount,
    received_at: row.received_at,
  });

  // Received but never posted; under 15 minutes old it is still posting.
  for (const payment of payments.filter((row) => row.ledger_entry_id === null)) {
    if (now - Date.parse(payment.received_at) <= POSTING_GRACE) {
      posting += 1;
      continue;
    }
    rows.push({
      kind: "NOT_POSTED",
      sort: payment.received_at,
      day: eatDay(payment.received_at),
      paybill: paybillRef(store, payment.collection_account_id),
      currency: payment.currency,
      clearing_account_id:
        accountOf(store, "COLLECTION_CLEARING", payment.collection_account_id)?.id ?? null,
      payment: paymentView(payment),
      entry: null,
      source_amount: payment.amount,
      ledger_amount: "0",
      difference: payment.amount,
    });
  }

  // Posted from collection, but naming no received payment.
  for (const entry of store.ledger_entry.filter(
    (row) => row.source_system === "COLLECTION" && inPeriod(row.created_at)
  )) {
    const [kind, id] = entry.source_reference.split(":");
    if (kind === "received_payment" && store.received_payment.some((row) => row.id === Number(id)))
      continue;
    const clearingLine = store.ledger_entry_line.find((line) => {
      const account = store.ledger_account.find((row) => row.id === line.ledger_account_id);
      return (
        line.ledger_entry_id === entry.ledger_entry_id &&
        account?.account_type === "COLLECTION_CLEARING"
      );
    });
    const clearing = store.ledger_account.find((row) => row.id === clearingLine?.ledger_account_id);
    rows.push({
      kind: "NO_PAYMENT",
      sort: entry.created_at,
      day: eatDay(entry.created_at),
      paybill: clearing?.owner_id ? paybillRef(store, clearing.owner_id) : null,
      currency: entry.currency,
      clearing_account_id: clearing?.id ?? null,
      payment: null,
      entry: { id: entry.ledger_entry_id, amount: entry.amount, created_at: entry.created_at },
      source_amount: "0",
      ledger_amount: entry.amount,
      difference: `-${entry.amount}`,
    });
  }

  // Posted payments against their entries' clearing debits, per EAT day, paybill and currency.
  const groups = new Map<
    string,
    { day: string; paybill: number; currency: string; source: bigint; ledger: bigint }
  >();
  for (const payment of payments.filter((row) => row.ledger_entry_id !== null)) {
    const key = `${eatDay(payment.received_at)}|${payment.collection_account_id}|${payment.currency}`;
    const group = groups.get(key) ?? {
      day: eatDay(payment.received_at),
      paybill: payment.collection_account_id,
      currency: payment.currency,
      source: ZERO,
      ledger: ZERO,
    };
    group.source += BigInt(payment.amount);
    const clearing = accountOf(store, "COLLECTION_CLEARING", payment.collection_account_id);
    group.ledger += sum(
      store.ledger_entry_line
        .filter(
          (line) =>
            line.ledger_entry_id === payment.ledger_entry_id &&
            line.ledger_account_id === clearing?.id
        )
        .map((line) => line.debit)
    );
    groups.set(key, group);
  }
  for (const group of groups.values())
    if (group.source !== group.ledger)
      rows.push({
        kind: "AMOUNT_DIFFERS",
        sort: `${group.day}T00:00:00`,
        day: group.day,
        paybill: paybillRef(store, group.paybill),
        currency: group.currency,
        clearing_account_id: accountOf(store, "COLLECTION_CLEARING", group.paybill)?.id ?? null,
        payment: null,
        entry: null,
        source_amount: String(group.source),
        ledger_amount: String(group.ledger),
        difference: String(group.source - group.ledger),
      });

  return { rows, posting, compared: payments.length };
}

function suspense(store: MockStore): Result {
  const accounts = store.ledger_account.filter(
    (row) => row.account_type === "SUSPENSE" && row.owner_id !== null
  );
  const rows: Row[] = [];
  for (const account of accounts) {
    const open = store.suspense_case.filter((row) => {
      if (row.status === "CLOSED" || row.received_payment_id === null) return false;
      const payment = store.received_payment.find((item) => item.id === row.received_payment_id);
      return (
        payment?.collection_account_id === account.owner_id && payment.currency === account.currency
      );
    });
    const amount = sum(
      open.map(
        (row) => store.received_payment.find((item) => item.id === row.received_payment_id)!.amount
      )
    );
    const difference = BigInt(account.balance) - amount;
    if (difference === ZERO) continue;
    rows.push({
      kind: "TOTALS_DIFFER",
      sort: String(account.owner_id).padStart(8, "0"),
      paybill: paybillRef(store, account.owner_id!),
      currency: account.currency,
      suspense_account_id: account.id,
      ledger_balance: account.balance,
      open_cases: { count: open.length, amount: String(amount) },
      difference: String(difference),
    });
  }
  return { rows, posting: 0, compared: accounts.length };
}

function payoutHolds(store: MockStore, from: number, to: number): Result {
  const ended = store.payout.filter(
    (row) =>
      ENDED.has(row.status) && Date.parse(row.created_at) >= from && Date.parse(row.created_at) < to
  );
  const rows: Row[] = [];
  for (const payout of ended) {
    const hold = store.ledger_hold.find((row) => row.hold_reference === `payout:${payout.id}`);
    // A payout that never reserved funds needs no hold.
    if (!hold && payout.funds_reserved_at === null) continue;
    const kind =
      hold?.status === "ACTIVE"
        ? "HOLD_STILL_ACTIVE"
        : payout.status === "SUCCESS"
          ? hold?.status === "CAPTURED"
            ? null
            : "NOT_CAPTURED"
          : hold?.status === "RELEASED"
            ? null
            : "NOT_RELEASED";
    if (!kind) continue;
    rows.push({
      kind,
      sort: payout.created_at,
      payout: {
        public_id: payout.public_id,
        client_reference: payout.client_reference,
        status: payout.status,
        merchant_id: payout.organisation_id,
        merchant_name:
          store.organisation.find((org) => org.id === payout.organisation_id)?.trading_name ?? "—",
        total_debit: String(BigInt(payout.amount) + BigInt(payout.fee_amount)),
        currency: payout.currency,
      },
      hold: hold
        ? { id: hold.id, reference: hold.hold_reference, status: hold.status, amount: hold.amount }
        : null,
    });
  }
  return { rows, posting: 0, compared: ended.length };
}

function float(store: MockStore): Result {
  const rows: Row[] = [];
  for (const account of store.payout_account) {
    const view = fundingAccountView(store, account);
    const ledger = accountOf(store, "PAYOUT_FLOAT", account.id);
    const base = {
      sort: String(account.id).padStart(8, "0"),
      funding_account: {
        id: account.id,
        name: account.name,
        identifier_masked: view.identifier_masked,
      },
      currency: account.currency,
      float_account_id: ledger?.id ?? null,
      reported_at: view.reported_at,
      stale: view.stale,
      ledger_balance: ledger?.balance ?? "0",
    };
    if (view.available_balance === null) {
      rows.push({ ...base, kind: "NOT_REPORTED", provider_balance: null, difference: null });
      continue;
    }
    const difference = cents(view.available_balance) - cents(ledger?.balance ?? "0");
    if (difference === ZERO) continue;
    rows.push({
      ...base,
      kind: "DIFFERS",
      provider_balance: view.available_balance,
      difference: decimal(difference),
    });
  }
  return { rows, posting: 0, compared: store.payout_account.length };
}

export function run(store: MockStore, check: Check, from: number, to: number): Result {
  if (check === "collections") return collections(store, from, to, Date.now());
  if (check === "suspense") return suspense(store);
  if (check === "payout-holds") return payoutHolds(store, from, to);
  return float(store);
}

export function handleReconciliation(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants } = ctx;
  if (parts[0] !== "ledger" || parts[1] !== "reconciliation") return undefined;
  if (!hasPermission(grants, P.ledgerView)) return envelope(403);
  if (request.method !== "GET") return envelope(422, null, "Reconciliation is read-only");
  if (parts.length === 3 && !(CHECKS as readonly string[]).includes(parts[2])) return envelope(404);
  if (parts.length > 3) return envelope(404);
  const from = Date.parse(query.get("from") ?? "");
  const to = Date.parse(query.get("to") ?? "");
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from)
    return envelope(422, null, "Send the period as ISO-8601 instants, from before to");

  if (parts.length === 2)
    return envelope(200, {
      checked_at: new Date().toISOString(),
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
      checks: CHECKS.map((check) => {
        const result = run(store, check, from, to);
        return {
          check,
          breaks: result.rows.length,
          posting: result.posting,
          compared: result.compared,
        };
      }),
    });

  const paging = pageParams(query);
  if (!paging) return envelope(422);
  const { rows } = run(store, parts[2] as Check, from, to);
  const totals: Record<string, number> = {};
  for (const row of rows) totals[row.kind] = (totals[row.kind] ?? 0) + 1;
  const ordered = rows
    .sort((a, b) => a.sort.localeCompare(b.sort))
    .map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== "sort")));
  return envelope(200, { ...pageOf(ordered, paging.page, paging.pageSize), totals });
}
