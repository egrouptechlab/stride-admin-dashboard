import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { eatDayToUtcRange, eatToday } from "../../time";
import { type MockContext } from "../context";
import { envelope, invalid, sumMoney } from "../core";
import { bucketsFor, previousCut } from "./dashboard";
import { position } from "./ledger-float";
import { CHECKS, run } from "./reconciliation";
import { report } from "./revenue";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore } from "@/types/db";

// `GET /ledger/dashboard` (contract → Finance dashboard, FIN-09). Each figure is worked out by the
// rules of the screen it opens (FIN-08 revenue, FIN-04 reconciliation, FIN-06 adjustments, FIN-05
// holds, FIN-07 float), so the dashboard and the screen always show the same number.

const DAY = 86_400_000;
const MAX_DAYS = 366;
/** The reconciliation page's default: the last 7 EAT days, today included. */
const RECONCILIATION_DAYS = 7;

const shiftDay = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) + days * DAY).toISOString().slice(0, 10);

/** FIN-08's totals for a period, largest fees first (ties keep FIN-08's currency order). */
function revenue(store: MockStore, from: number, to: number) {
  return report(store, { from, to })
    .totals.map((row) => ({
      currency: row.currency,
      collection_fees: row.collection_fees,
      payout_fees: row.payout_fees,
      fees: row.fees,
      provider_charges: row.provider_charges,
      net_revenue: row.net_revenue,
      matches_ledger: row.fee_difference === "0" && row.charge_difference === "0",
    }))
    .sort((a, b) => {
      const diff = BigInt(b.fees) - BigInt(a.fees);
      return diff > BigInt(0) ? 1 : diff < BigInt(0) ? -1 : 0;
    });
}

/**
 * Net revenue per bucket, by FIN-08's timing rules. Each bucket is cut to the period, so the
 * buckets add up to the period's net revenue exactly.
 */
function series(store: MockStore, from: number, to: number) {
  const { unit, step, starts } = bucketsFor(from, to);
  return {
    unit,
    buckets: starts.map((start) => ({
      start: new Date(start).toISOString(),
      net_revenue: report(store, { from: Math.max(start, from), to: Math.min(start + step, to) })
        .totals.filter((row) => row.fees !== "0" || row.provider_charges !== "0")
        .map((row) => ({ currency: row.currency, amount: row.net_revenue })),
    })),
  };
}

function reconciliation(store: MockStore) {
  const today = eatToday();
  const range = eatDayToUtcRange(shiftDay(today, -(RECONCILIATION_DAYS - 1)), today);
  const checks = CHECKS.map((check) => ({
    check,
    breaks: run(store, check, Date.parse(range.from), Date.parse(range.to)).rows.length,
  }));
  return { breaks: checks.reduce((sum, item) => sum + item.breaks, 0), checks };
}

function adjustments(store: MockStore) {
  const waiting = store.ledger_adjustment
    .filter((row) => row.status === "PENDING_APPROVAL")
    .map((row) => row.created_at)
    .sort();
  return { waiting: waiting.length, oldest_prepared_at: waiting[0] ?? null };
}

/** ACTIVE holds past `expires_at`, in the holds list's order (oldest first), as it sums them. */
function expiredHolds(store: MockStore) {
  const now = Date.now();
  const rows = store.ledger_hold
    .filter(
      (row) => row.status === "ACTIVE" && row.expires_at != null && Date.parse(row.expires_at) < now
    )
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
  return {
    count: rows.length,
    held: sumMoney(rows, (row) => row).map(({ currency, amount }) => ({ currency, amount })),
    oldest_expired_at: rows.map((row) => row.expires_at!).sort()[0] ?? null,
  };
}

function inTransit(store: MockStore) {
  const { in_transit, open_sweeps } = position(store);
  return in_transit.map((row) => ({
    currency: row.currency,
    left_over: row.left_over,
    left_over_since: row.left_over_since,
    open_sweeps: open_sweeps.filter((sweep) => sweep.currency === row.currency).length,
    open_amount: row.open_amount,
    oldest_open_since: row.oldest_open_since,
  }));
}

export function handleLedgerDashboard(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants } = ctx;
  if (parts[0] !== "ledger" || parts[1] !== "dashboard" || parts.length !== 2) return undefined;
  if (request.method !== "GET") return envelope(404);
  if (!hasPermission(grants, P.ledgerView)) return envelope(403);
  if ([...query.keys()].some((key) => key !== "from" && key !== "to")) return envelope(422);
  const from = Date.parse(query.get("from") ?? "");
  const to = Date.parse(query.get("to") ?? "");
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from || to - from > MAX_DAYS * DAY)
    return invalid([{ field: "from", message: `Choose a period of 1 to ${MAX_DAYS} days` }]);
  const cut = previousCut(from, to);
  const previous = series(store, cut.start, from);
  return envelope(200, {
    checked_at: new Date().toISOString(),
    revenue: revenue(store, from, to),
    series: series(store, from, to),
    previous: {
      from: new Date(cut.start).toISOString(),
      to: new Date(cut.end).toISOString(),
      revenue: revenue(store, cut.start, cut.end),
      series: { buckets: previous.buckets },
    },
    reconciliation: reconciliation(store),
    adjustments: adjustments(store),
    expired_holds: expiredHolds(store),
    in_transit: inTransit(store),
  });
}
