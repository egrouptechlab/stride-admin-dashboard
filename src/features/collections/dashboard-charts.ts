/**
 * Shapes the dashboard's analytics fields (contract → Collections dashboard → Analytics fields) for
 * the charts. The BFF counts and sums; these only label buckets, pick what to draw and format it.
 */
import { formatMoney } from "@/lib/money";
import type { CollectionsDashboard, MoneyCount } from "./model";

type Series = CollectionsDashboard["series"];
type Unit = Series["unit"];
type Bucket = Pick<Series["buckets"][number], "start" | "requests" | "paid" | "failed"> & {
  received: MoneyCount[];
};

const EAT = "Africa/Nairobi";
const hour = new Intl.DateTimeFormat("en-GB", {
  timeZone: EAT,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const day = new Intl.DateTimeFormat("en-GB", { timeZone: EAT, day: "numeric", month: "short" });

/** A bucket's axis label in EAT: "09:00", "12 Nov" or "w/c 29 Jun" (week commencing). */
export function bucketLabel(start: string, unit: Unit): string {
  const at = new Date(start);
  if (unit === "hour") return hour.format(at);
  return unit === "week" ? `w/c ${day.format(at)}` : day.format(at);
}

/** Requests per bucket as paid, still pending and ended unpaid (the contract's remainder rule). */
export function requestColumns(buckets: readonly Bucket[], unit: Unit) {
  return buckets.map((bucket) => ({
    label: bucketLabel(bucket.start, unit),
    start: bucket.start,
    paid: bucket.paid,
    pending: bucket.requests - bucket.paid - bucket.failed,
    failed: bucket.failed,
  }));
}

/** The currency with the most payments in the period, or null when nothing was received. */
export function chartCurrency(buckets: readonly Bucket[]): string | null {
  const counts = new Map<string, number>();
  for (const item of buckets.flatMap((bucket) => bucket.received))
    counts.set(item.currency, (counts.get(item.currency) ?? 0) + item.count);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * Money received per bucket in one currency. `amount` is only the bar's height; every figure shown
 * is `display`, formatted from the exact string.
 */
export function moneyColumns(buckets: readonly Bucket[], unit: Unit, currency: string) {
  return buckets.map((bucket) => {
    const exact = bucket.received.find((item) => item.currency === currency)?.amount ?? "0";
    return {
      label: bucketLabel(bucket.start, unit),
      start: bucket.start,
      amount: Number(exact),
      display: formatMoney(exact, currency),
    };
  });
}
