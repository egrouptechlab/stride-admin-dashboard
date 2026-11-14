import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope, invalid } from "../core";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore } from "@/types/db";

// `/ledger/revenue` (contract → Revenue and costs, FIN-08). Fees earned and provider charges for
// a period, from the records that earn or cost money, checked against the ledger's FEE_REVENUE and
// PROVIDER_FEE_EXPENSE movements for the same period. Read-only.

const DAY_MS = 86_400_000;
const MAX_DAYS = 366;
const ZERO = BigInt(0);

type Range = { from: number; to: number };
const within = (at: string | null | undefined, range: Range) =>
  !!at && Date.parse(at) >= range.from && Date.parse(at) < range.to;
const add = (a: string, b: string) => String(BigInt(a) + BigInt(b));
const byLargest =
  <T>(amount: (row: T) => string, name: (row: T) => string) =>
  (a: T, b: T) => {
    const diff = BigInt(amount(b)) - BigInt(amount(a));
    return diff > ZERO ? 1 : diff < ZERO ? -1 : name(a).localeCompare(name(b));
  };

/** Rows grouped by key: the first sight makes the row, later ones add to it. */
function grouped<T, R>(
  items: T[],
  key: (item: T) => string,
  make: (item: T) => R,
  merge: (row: R, item: T) => void
) {
  const rows = new Map<string, R>();
  for (const item of items) {
    const row = rows.get(key(item));
    if (row) merge(row, item);
    else rows.set(key(item), make(item));
  }
  return [...rows.values()];
}

const merchantOf = (store: MockStore, id: number) => ({
  id,
  name: store.organisation.find((org) => org.id === id)?.trading_name ?? `Merchant ${id}`,
});

export function report(store: MockStore, range: Range) {
  const collection = grouped(
    store.received_payment.filter(
      (row) =>
        row.ledger_entry_id !== null &&
        row.organisation_id !== null &&
        within(row.ledger_posted_at ?? row.received_at, range)
    ),
    (row) => `${row.organisation_id}:${row.merchant_service_id}:${row.currency}`,
    (row) => {
      const service = store.merchant_service.find((item) => item.id === row.merchant_service_id);
      return {
        merchant: merchantOf(store, row.organisation_id!),
        service: service ? { id: service.id, code: service.service_code } : null,
        currency: row.currency,
        count: 1,
        amount: row.amount,
        fees: row.fee_amount,
      };
    },
    (group, row) => {
      group.count += 1;
      group.amount = add(group.amount, row.amount);
      group.fees = add(group.fees, row.fee_amount);
    }
  ).sort(
    byLargest(
      (row) => row.fees,
      (row) => row.merchant.name
    )
  );

  const payouts = grouped(
    store.payout.filter((row) => row.status === "SUCCESS" && within(row.completed_at, range)),
    (row) => `${row.organisation_id}:${row.destination_type}:${row.currency}`,
    (row) => ({
      merchant: merchantOf(store, row.organisation_id),
      destination_type: row.destination_type,
      currency: row.currency,
      count: 1,
      amount: row.amount,
      fees: row.fee_amount,
    }),
    (group, row) => {
      group.count += 1;
      group.amount = add(group.amount, row.amount);
      group.fees = add(group.fees, row.fee_amount);
    }
  ).sort(
    byLargest(
      (row) => row.fees,
      (row) => row.merchant.name
    )
  );

  const currencyOfPayout = (payoutId: number) =>
    store.payout.find((row) => row.id === payoutId)?.currency ?? "KES";
  const charges = grouped(
    store.payout_attempt.filter(
      (row) =>
        row.status === "SUCCESS" && row.provider_fee !== null && within(row.completed_at, range)
    ),
    (row) => `${row.payment_provider_id}:${row.rail}:${currencyOfPayout(row.payout_id)}`,
    (row) => {
      const provider = store.payout_provider.find((item) => item.id === row.payment_provider_id);
      return {
        provider: {
          id: row.payment_provider_id,
          name: provider?.name ?? `Provider ${row.payment_provider_id}`,
        },
        rail: row.rail,
        currency: currencyOfPayout(row.payout_id),
        count: 1,
        charges: row.provider_fee!,
      };
    },
    (group, row) => {
      group.count += 1;
      group.charges = add(group.charges, row.provider_fee!);
    }
  ).sort(
    byLargest(
      (row) => row.charges,
      (row) => row.provider.name
    )
  );

  // The ledger's movements on the two accounts, per currency, over entries made in the period.
  const entries = new Set(
    store.ledger_entry
      .filter((entry) => within(entry.created_at, range))
      .map((entry) => entry.ledger_entry_id)
  );
  const movement = new Map<string, { revenue: bigint; expense: bigint }>();
  for (const line of store.ledger_entry_line) {
    if (!entries.has(line.ledger_entry_id)) continue;
    const account = store.ledger_account.find((row) => row.id === line.ledger_account_id)!;
    if (account.account_type !== "FEE_REVENUE" && account.account_type !== "PROVIDER_FEE_EXPENSE")
      continue;
    const moved = movement.get(account.currency) ?? { revenue: ZERO, expense: ZERO };
    if (account.account_type === "FEE_REVENUE")
      moved.revenue += BigInt(line.credit) - BigInt(line.debit);
    else moved.expense += BigInt(line.debit) - BigInt(line.credit);
    movement.set(account.currency, moved);
  }

  const sumOf = <T extends { currency: string }>(
    rows: T[],
    currency: string,
    value: (row: T) => string
  ) =>
    rows
      .filter((row) => row.currency === currency)
      .reduce((total, row) => total + BigInt(value(row)), ZERO);
  const currencies = [
    ...new Set([
      ...collection.map((row) => row.currency),
      ...payouts.map((row) => row.currency),
      ...charges.map((row) => row.currency),
      ...[...movement]
        .filter(([, moved]) => moved.revenue !== ZERO || moved.expense !== ZERO)
        .map(([code]) => code),
    ]),
  ].sort();
  const totals = currencies.map((currency) => {
    const collectionFees = sumOf(collection, currency, (row) => row.fees);
    const payoutFees = sumOf(payouts, currency, (row) => row.fees);
    const providerCharges = sumOf(charges, currency, (row) => row.charges);
    const fees = collectionFees + payoutFees;
    const ledger = movement.get(currency) ?? { revenue: ZERO, expense: ZERO };
    return {
      currency,
      collection_fees: String(collectionFees),
      payout_fees: String(payoutFees),
      fees: String(fees),
      provider_charges: String(providerCharges),
      net_revenue: String(fees - providerCharges),
      ledger_fee_revenue: String(ledger.revenue),
      fee_difference: String(fees - ledger.revenue),
      ledger_provider_expense: String(ledger.expense),
      charge_difference: String(providerCharges - ledger.expense),
    };
  });

  return {
    from: new Date(range.from).toISOString(),
    to: new Date(range.to).toISOString(),
    checked_at: new Date().toISOString(),
    collection_fees: collection,
    payout_fees: payouts,
    provider_charges: charges,
    totals,
  };
}

export function handleRevenue(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants } = ctx;
  if (parts[0] !== "ledger" || parts[1] !== "revenue" || parts.length !== 2) return undefined;
  if (request.method !== "GET") return envelope(404);
  if (!hasPermission(grants, P.ledgerView)) return envelope(403);
  if ([...query.keys()].some((key) => key !== "from" && key !== "to")) return envelope(422);
  const from = Date.parse(query.get("from") ?? "");
  const to = Date.parse(query.get("to") ?? "");
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from || to - from > MAX_DAYS * DAY_MS)
    return invalid([{ field: "from", message: `Choose a period of 1 to ${MAX_DAYS} days` }]);
  return envelope(200, report(store, { from, to }));
}
