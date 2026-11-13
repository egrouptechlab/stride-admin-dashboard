/**
 * Shapes the payouts dashboard's analytics fields (contract → Payouts dashboard → Analytics
 * fields) for the charts and statistics. The BFF counts, sums and ranks; these only label, pick
 * what to draw and format it.
 */
import { bucketLabel, moneyColumns, topCurrency, type SeriesUnit } from "@/lib/dashboard-series";
import type { PayoutsDashboard } from "./model";

type Bucket = PayoutsDashboard["series"]["buckets"][number];

/** Under this many payouts a percentile or rate is labelled as a small sample. */
export const SMALL_SAMPLE = 20;

/** Payouts per bucket as succeeded, still in flight and ended unpaid (the remainder rule). */
export function payoutColumns(buckets: readonly Bucket[], unit: SeriesUnit) {
  return buckets.map((bucket) => ({
    label: bucketLabel(bucket.start, unit),
    start: bucket.start,
    succeeded: bucket.succeeded,
    inFlight: bucket.payouts - bucket.succeeded - bucket.failed,
    failed: bucket.failed,
  }));
}

/** The currency with the most payouts paid in the period, or null when nothing was paid. */
export const paidCurrency = (buckets: readonly Bucket[]) =>
  topCurrency(buckets, (bucket) => bucket.paid);

/** Money paid per bucket in one currency, formatted from the exact string. */
export const paidColumns = (buckets: readonly Bucket[], unit: SeriesUnit, currency: string) =>
  moneyColumns(buckets, unit, currency, (bucket) => bucket.paid);

export const smallSample = (count: number) => count < SMALL_SAMPLE;

/** A completion time in the largest sensible units: "41 s", "6 min 20 s", "2 h 5 min". */
export function formatSeconds(seconds: number | null): string {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) {
    const rest = seconds % 60;
    return `${Math.floor(seconds / 60)} min${rest ? ` ${rest} s` : ""}`;
  }
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${Math.floor(seconds / 3600)} h${minutes ? ` ${minutes} min` : ""}`;
}
