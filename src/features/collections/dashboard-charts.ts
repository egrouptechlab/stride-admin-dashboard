/**
 * Shapes the dashboard's analytics fields (contract → Collections dashboard → Analytics fields) for
 * the charts. The BFF counts and sums; these only label buckets, pick what to draw and format it.
 */
import {
  bucketLabel,
  moneyColumns as seriesMoneyColumns,
  topCurrency,
  type MoneyCount,
} from "@/lib/dashboard-series";
import type { CollectionsDashboard } from "./model";

type Series = CollectionsDashboard["series"];
type Unit = Series["unit"];
type Bucket = Pick<Series["buckets"][number], "start" | "requests" | "paid" | "failed"> & {
  received: MoneyCount[];
};

export { bucketLabel };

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
export const chartCurrency = (buckets: readonly Bucket[]) =>
  topCurrency(buckets, (bucket) => bucket.received);

/** Money received per bucket in one currency, formatted from the exact string. */
export const moneyColumns = (buckets: readonly Bucket[], unit: Unit, currency: string) =>
  seriesMoneyColumns(buckets, unit, currency, (bucket) => bucket.received);
