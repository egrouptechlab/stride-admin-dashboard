/**
 * Day ranges and the period presets ("today", "3", "7", "30", "90", "custom") an Overview screen's
 * period filter offers: the days a service's date-range filter should carry, and the same number
 * of days immediately before them, to compare against. UTC days throughout (rule 8); a custom
 * range is picked and validated in UTC before it ever reaches a service call.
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

/** Inclusive UTC days, `YYYY-MM-DD`, as a service filters them. */
export interface DayRange {
  fromDay: string;
  toDay: string;
}

/** What an Overview shows: a preset ending today, or a custom range of days. */
export type OverviewSelection =
  | { preset: Exclude<OverviewPreset, "custom"> }
  | { preset: "custom"; fromDay: string; toDay: string };

/** The longest custom range, so one refresh stays a bounded number of calls. */
export const MAX_OVERVIEW_DAYS = 92;

export const DAY = 86_400_000;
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

/** A custom range an Overview accepts: real days, in order, not in the future, not too long. */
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
