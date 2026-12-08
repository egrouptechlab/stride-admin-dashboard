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
 * This period's money per bucket in one currency, beside the previous period's bucket at the same
 * position. `amount` and `previous` are only the lines' heights; what is shown is `display` and
 * `previousDisplay`, formatted from the BFF's exact strings.
 */
export function moneyLineColumns<B extends { start: string }>(
  buckets: readonly B[],
  previous: readonly B[],
  unit: SeriesUnit,
  currency: string,
  money: (bucket: B) => MoneyCount[]
) {
  const exact = (bucket: B | undefined) =>
    (bucket && money(bucket).find((item) => item.currency === currency)?.amount) ?? "0";
  return buckets.map((bucket, index) => {
    const now = exact(bucket);
    const before = exact(previous[index]);
    return {
      label: bucketLabel(bucket.start, unit),
      start: bucket.start,
      amount: Number(now),
      display: formatMoney(now, currency),
      previous: Number(before),
      previousDisplay: formatMoney(before, currency),
    };
  });
}

/** A rate per bucket as a percentage for the line; null (a gap) where nothing ended. */
export function rateLineColumns<B extends { start: string }>(
  buckets: readonly B[],
  unit: SeriesUnit,
  bps: (bucket: B) => number | null
) {
  return buckets.map((bucket) => {
    const value = bps(bucket);
    return {
      label: bucketLabel(bucket.start, unit),
      start: bucket.start,
      rate: value === null ? null : value / 100,
    };
  });
}

/** How a figure moved against the previous period of equal length. */
export interface Change {
  direction: "up" | "down" | "flat";
  text: string;
}

const MINUS = "\u2212";
const ZERO = BigInt(0);

/** Two exact decimal strings ("6400", "6400.00") as integers in the same smallest unit. */
function sameScale(a: string, b: string): [bigint, bigint] {
  const [aWhole, aPart = ""] = a.split(".");
  const [bWhole, bPart = ""] = b.split(".");
  const places = Math.max(aPart.length, bPart.length);
  return [BigInt(aWhole + aPart.padEnd(places, "0")), BigInt(bWhole + bPart.padEnd(places, "0"))];
}

/**
 * Money (or a count) against the previous period, in percent to one decimal, worked out on the
 * exact decimal strings so amounts beyond 2^53 compare correctly. Null without a comparison.
 */
export function moneyChange(current: string, previous: string | undefined): Change | null {
  if (previous === undefined) return null;
  const [now, before] = sameScale(current, previous);
  if (before === ZERO) return now === ZERO ? null : { direction: "up", text: "New this period" };
  const diff = now - before;
  const tenths = (diff < ZERO ? -diff : diff) * BigInt(1000);
  // Half up, in tenths of a percent.
  const rounded = (tenths + before / BigInt(2)) / before;
  const text = `${rounded / BigInt(10)}.${rounded % BigInt(10)}%`;
  if (diff === ZERO) return { direction: "flat", text: "0.0%" };
  return diff > ZERO
    ? { direction: "up", text: `+${text}` }
    : { direction: "down", text: `${MINUS}${text}` };
}

export const countChange = (current: number, previous: number | undefined) =>
  moneyChange(String(current), previous === undefined ? undefined : String(previous));

/** A rate against the previous period, in percentage points; null when either has none. */
export function rateChange(current: number | null, previous: number | null): Change | null {
  if (current === null || previous === null) return null;
  const diff = current - previous;
  const points = `${(Math.abs(diff) / 100).toFixed(1)} pts`;
  if (diff === 0) return { direction: "flat", text: "0.0 pts" };
  return diff > 0
    ? { direction: "up", text: `+${points}` }
    : { direction: "down", text: `${MINUS}${points}` };
}

/** Under this many, a rate or percentile is labelled as a small sample. */
export const SMALL_SAMPLE = 20;
export const smallSample = (count: number) => count < SMALL_SAMPLE;

/** A duration in the largest sensible units: "41 s", "6 min 20 s", "2 h 5 min". */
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

const time = new Intl.DateTimeFormat("en-GB", {
  timeZone: EAT,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * What a period is compared with. While a period runs the BFF cuts the previous one at the same
 * elapsed time (contract → running periods); the label says where it stops, in EAT: "previous
 * day to 10:40", "previous 7 days to 10:40 on 14 Nov". `fullEnd` is where the whole previous
 * period would end: this period's start.
 */
export function comparisonLabel(
  base: string,
  previous: { from: string; to: string },
  fullEnd: string
): string {
  const cut = Date.parse(previous.to);
  if (cut >= Date.parse(fullEnd)) return base;
  const at = new Date(cut);
  const oneDay = Date.parse(fullEnd) - Date.parse(previous.from) <= 86_400_000;
  return `${base} to ${time.format(at)}${oneDay ? "" : ` on ${day.format(at)}`}`;
}
