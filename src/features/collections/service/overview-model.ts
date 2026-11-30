import { moneyChange, rateChange, type Change } from "@/lib/dashboard-series";
import {
  daySpan,
  outcomeOf,
  readServiceTime,
  timeBuckets,
  type EndpointHealth,
  type LookupSummary,
  type Outcome,
  type Section,
} from "./model";

/*
 * The Collections overview: a period of payment requests and C2B receipts from collection-service,
 * set against the period before it. Counts are the service's exact totals; money, the hourly
 * pattern and failure reasons are worked from the rows it returns (newest first, up to a cap), and
 * the page says when that is only part of the period.
 */

export type OverviewPreset = "today" | "3" | "7" | "30" | "90" | "custom";
export const OVERVIEW_PRESETS: readonly OverviewPreset[] = [
  "today",
  "3",
  "7",
  "30",
  "90",
  "custom",
];

/** Inclusive UTC days, `YYYY-MM-DD`, as collection-service filters them. */
export interface DayRange {
  fromDay: string;
  toDay: string;
}

/** What the overview shows: a preset ending today, or a custom range of days. */
export type OverviewSelection =
  | { preset: Exclude<OverviewPreset, "custom"> }
  | { preset: "custom"; fromDay: string; toDay: string };

/** The longest custom range, so one refresh stays a bounded number of calls. */
export const MAX_OVERVIEW_DAYS = 92;

const DAY = 86_400_000;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const dayStart = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Today's UTC day, `YYYY-MM-DD`. */
export const utcToday = (now: Date = new Date()) => isoDay(now.getTime());

/** The selection's days, and the same number of days just before them. */
export function overviewPeriods(
  selection: OverviewSelection,
  now: Date = new Date()
): { period: DayRange; previous: DayRange } {
  let from: number;
  let to: number;
  if (selection.preset === "custom") {
    from = dayStart(selection.fromDay);
    to = dayStart(selection.toDay);
  } else {
    to = dayStart(utcToday(now));
    const days = selection.preset === "today" ? 1 : Number(selection.preset);
    from = to - (days - 1) * DAY;
  }
  const days = Math.round((to - from) / DAY) + 1;
  return {
    period: { fromDay: isoDay(from), toDay: isoDay(to) },
    previous: { fromDay: isoDay(from - days * DAY), toDay: isoDay(from - DAY) },
  };
}

/** A custom range the overview accepts: real days, in order, not in the future, not too long. */
export function customRangeProblem(range: DayRange, now: Date = new Date()): string | null {
  const [from, to] = [dayStart(range.fromDay), dayStart(range.toDay)];
  if (Number.isNaN(from) || Number.isNaN(to)) return "Choose a start and an end day";
  if (from > to) return "The start day must come before the end day";
  if (to > dayStart(utcToday(now))) return "Choose days up to today";
  if ((to - from) / DAY + 1 > MAX_OVERVIEW_DAYS) return `Choose at most ${MAX_OVERVIEW_DAYS} days`;
  return null;
}

export const PRESET_LABELS: Record<OverviewPreset, string> = {
  today: "Today",
  "3": "Last 3 days",
  "7": "Last 7 days",
  "30": "Last 30 days",
  "90": "Last 90 days",
  custom: "Custom range",
};

const dayMonth = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** "Last 7 days", or a custom range as "3 Nov – 24 Nov". */
export function periodName(preset: OverviewPreset, period: DayRange): string {
  if (preset !== "custom") return PRESET_LABELS[preset];
  const day = (value: string) => dayMonth.format(new Date(dayStart(value)));
  return period.fromDay === period.toDay
    ? day(period.fromDay)
    : `${day(period.fromDay)} – ${day(period.toDay)}`;
}

/** "previous day", "previous 7 days": what the period is compared with. */
export function againstName(period: DayRange): string {
  const days = Math.round((dayStart(period.toDay) - dayStart(period.fromDay)) / DAY) + 1;
  return days === 1 ? "previous day" : `previous ${days} days`;
}

// ── Exact money ──────────────────────────────────────────────────────────────────────────

/** Amounts are summed as whole ten-thousandths in BigInt, so no float ever touches money. */
const SCALE = 4;
const TEN = BigInt(10);
const ZERO = BigInt(0);
const UNIT = TEN ** BigInt(SCALE);

/** "1,234.50"-free decimal string → ten-thousandths. Anything unreadable counts as zero. */
export function toUnits(value: string | null): bigint {
  const match = value === null ? null : /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) return ZERO;
  const units =
    BigInt(match[2]) * UNIT + BigInt((match[3] ?? "").padEnd(SCALE, "0").slice(0, SCALE));
  return match[1] ? -units : units;
}

/** Ten-thousandths → a decimal string with at least two places: "1234.50", "0.1250". */
export function fromUnits(units: bigint): string {
  const negative = units < ZERO;
  const size = negative ? -units : units;
  let fraction = (size % UNIT).toString().padStart(SCALE, "0");
  while (fraction.length > 2 && fraction.endsWith("0")) fraction = fraction.slice(0, -1);
  return `${negative ? "-" : ""}${size / UNIT}.${fraction}`;
}

/** Sizes a chart mark only; never shown. */
const markSize = (units: bigint) => Number(units) / Number(UNIT);

// ── What the page receives ───────────────────────────────────────────────────────────────

export interface OverviewBucket {
  key: string;
  label: string;
  /** Payment requests by outcome. */
  success: number;
  failed: number;
  open: number;
  other: number;
  /** Paid ÷ (paid + failed) in basis points; null when nothing ended. */
  rateBps: number | null;
  /** Money received (C2B receipts) as an exact string, its mark size, and the previous period's. */
  received: string;
  receivedSize: number;
  previousReceived: string;
  previousReceivedSize: number;
  receipts: number;
}

export interface OverviewActivity {
  unit: "hour" | "day";
  buckets: OverviewBucket[];
  /** Exact sums over the rows read. */
  received: string;
  previousReceived: string;
  fees: string;
  previousFees: string;
  /** Payment requests per hour of the day in EAT (index 0 = 00:00–01:00). */
  hours: number[];
  /** Why payment requests failed, in the service's words, most common first. */
  reasons: { label: string; count: number }[];
  /** Rows read against the service's totals: when fewer, money and patterns are partial. */
  coverage: { requests: [number, number]; receipts: [number, number] };
}

export interface Overview {
  preset: OverviewPreset;
  period: DayRange;
  previous: DayRange;
  generatedAt: string;
  requests: Section<{ now: LookupSummary; before: LookupSummary }>;
  receipts: Section<{ now: LookupSummary; before: LookupSummary }>;
  activity: Section<OverviewActivity>;
  health: EndpointHealth[];
}

// ── Working it out ───────────────────────────────────────────────────────────────────────

/** The few fields the overview reads from a row. */
export interface RequestPoint {
  at: string | null;
  status: string;
  reason: string | null;
}
export interface ReceiptPoint {
  at: string | null;
  amount: string | null;
  charges: string | null;
}

const EAT_OFFSET_HOURS = 3;

function bucketIndex(range: DayRange, unit: "hour" | "day", at: string | null): number {
  const time = readServiceTime(at);
  if (!time) return -1;
  const step = unit === "hour" ? 3_600_000 : DAY;
  const count = unit === "hour" ? 24 : daySpan(range.fromDay, range.toDay);
  const index = Math.floor((Date.parse(time) - Date.parse(`${range.fromDay}T00:00:00Z`)) / step);
  return index >= 0 && index < count ? index : -1;
}

const rateBps = (success: number, failed: number) =>
  success + failed ? Math.round((success * 10_000) / (success + failed)) : null;

export function buildActivity(
  period: DayRange,
  previous: DayRange,
  input: {
    requests: { rows: RequestPoint[]; total: number };
    receipts: { rows: ReceiptPoint[]; total: number };
    previousReceipts: ReceiptPoint[];
  }
): OverviewActivity {
  const { unit, buckets: shells } = timeBuckets("requests", period, []);
  const received = shells.map(() => ZERO);
  const before = shells.map(() => ZERO);
  const receipts = shells.map(() => 0);
  const counts = shells.map(() => ({ success: 0, failed: 0, open: 0, other: 0 }));
  const hours = Array.from({ length: 24 }, () => 0);
  const reasons = new Map<string, number>();
  let fees = ZERO;
  let previousFees = ZERO;

  for (const row of input.requests.rows) {
    const outcome: Outcome = outcomeOf("requests", row.status);
    const index = bucketIndex(period, unit, row.at);
    if (index >= 0) counts[index][outcome] += 1;
    const time = readServiceTime(row.at);
    if (time) hours[(new Date(time).getUTCHours() + EAT_OFFSET_HOURS) % 24] += 1;
    if (outcome === "failed") {
      const label = row.reason?.trim() || "No reason given";
      reasons.set(label, (reasons.get(label) ?? 0) + 1);
    }
  }
  for (const row of input.receipts.rows) {
    const index = bucketIndex(period, unit, row.at);
    fees += toUnits(row.charges);
    if (index < 0) continue;
    received[index] += toUnits(row.amount);
    receipts[index] += 1;
  }
  for (const row of input.previousReceipts) {
    const index = bucketIndex(previous, unit, row.at);
    previousFees += toUnits(row.charges);
    if (index >= 0) before[index] += toUnits(row.amount);
  }

  const sum = (values: bigint[]) => values.reduce((total, value) => total + value, ZERO);
  return {
    unit,
    buckets: shells.map((shell, index) => ({
      key: shell.key,
      label: shell.label,
      ...counts[index],
      rateBps: rateBps(counts[index].success, counts[index].failed),
      received: fromUnits(received[index]),
      receivedSize: markSize(received[index]),
      previousReceived: fromUnits(before[index]),
      previousReceivedSize: markSize(before[index]),
      receipts: receipts[index],
    })),
    received: fromUnits(sum(received)),
    previousReceived: fromUnits(sum(before)),
    fees: fromUnits(fees),
    previousFees: fromUnits(previousFees),
    hours,
    reasons: [...reasons]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    coverage: {
      requests: [input.requests.rows.length, input.requests.total],
      receipts: [input.receipts.rows.length, input.receipts.total],
    },
  };
}

/** Money against the previous period, worked on the exact sums. */
export const amountChange = (now: string, before: string): Change | null =>
  moneyChange(String(toUnits(now)), String(toUnits(before)));

/** Paid ÷ (paid + failed) for a whole period, in basis points. */
export const successBps = (summary: LookupSummary) =>
  rateBps(summary.counts.success, summary.counts.failed);

export const successChange = (now: LookupSummary, before: LookupSummary) =>
  rateChange(successBps(now), successBps(before));
