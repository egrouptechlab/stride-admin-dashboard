/**
 * Helpers for the dashboards' time series (COL-08, PAY-11). The BFF counts and sums each bucket;
 * these only label buckets, pick the currency to draw and format money for display.
 */
import { formatMoney } from "@/lib/money";

/** How the BFF buckets a period: hours for one EAT day, days up to 92 days, weeks beyond. */
export type SeriesUnit = "hour" | "day" | "week";

/** A count of payments and their sum in one currency, money as a whole-unit string. */
export interface MoneyCount {
  currency: string;
  count: number;
  amount: string;
}

const EAT = "Africa/Nairobi";
const hour = new Intl.DateTimeFormat("en-GB", {
  timeZone: EAT,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const day = new Intl.DateTimeFormat("en-GB", { timeZone: EAT, day: "numeric", month: "short" });

/** A bucket's axis label in EAT: "09:00", "12 Nov" or "w/c 29 Jun" (week commencing). */
export function bucketLabel(start: string, unit: SeriesUnit): string {
  const at = new Date(start);
  if (unit === "hour") return hour.format(at);
  return unit === "week" ? `w/c ${day.format(at)}` : day.format(at);
}

/** The currency with the most payments across the buckets, or null when there is no money. */
export function topCurrency<B>(buckets: readonly B[], money: (bucket: B) => MoneyCount[]) {
  const counts = new Map<string, number>();
  for (const item of buckets.flatMap(money))
    counts.set(item.currency, (counts.get(item.currency) ?? 0) + item.count);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * Money per bucket in one currency. `amount` is only the bar's height; every figure shown is
 * `display`, formatted from the exact string.
 */
export function moneyColumns<B extends { start: string }>(
  buckets: readonly B[],
  unit: SeriesUnit,
  currency: string,
  money: (bucket: B) => MoneyCount[]
) {
  return buckets.map((bucket) => {
    const exact = money(bucket).find((item) => item.currency === currency)?.amount ?? "0";
    return {
      label: bucketLabel(bucket.start, unit),
      start: bucket.start,
      amount: Number(exact),
      display: formatMoney(exact, currency),
    };
  });
}
