/*
 * The period switch a list page carries in its top bar, as the Collections overview has it:
 * every record, today, the last 3, 7, 30 or 90 days, or a custom range. Days are calendar days
 * (`YYYY-MM-DD`) in whatever zone the list's service filters by; the URL keeps the range, and the
 * switch shows the preset that range is.
 */

export const LIST_PRESETS = ["all", "today", "3", "7", "30", "90", "custom"] as const;
export type ListPreset = (typeof LIST_PRESETS)[number];

export interface ListRange {
  fromDay: string;
  toDay: string;
}

const DAY = 86_400_000;
const dayStart = (day: string) => Date.parse(`${day}T00:00:00Z`);
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The days a preset covers, ending `today`; "all" is no bound at all. */
export function listPresetRange(preset: Exclude<ListPreset, "custom">, today: string): ListRange {
  if (preset === "all") return { fromDay: "", toDay: "" };
  const days = preset === "today" ? 1 : Number(preset);
  return { fromDay: isoDay(dayStart(today) - (days - 1) * DAY), toDay: today };
}

/** The preset a range is, or "custom" when it is none of them. */
export function listPresetFor(range: ListRange, today: string): ListPreset {
  if (!range.fromDay && !range.toDay) return "all";
  for (const preset of LIST_PRESETS) {
    if (preset === "all" || preset === "custom") continue;
    const days = listPresetRange(preset, today);
    if (days.fromDay === range.fromDay && days.toDay === range.toDay) return preset;
  }
  return "custom";
}

export const LIST_PRESET_LABELS: Record<ListPreset, string> = {
  all: "All",
  today: "Today",
  "3": "3 days",
  "7": "7 days",
  "30": "30 days",
  "90": "90 days",
  custom: "Custom",
};

const dayMonth = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** What the bar says is shown: "Today", "Last 7 days", "3 Nov 2026 – 24 Nov 2026". */
export function listPeriodName(range: ListRange, today: string, all: string): string {
  const preset = listPresetFor(range, today);
  if (preset === "all") return all;
  if (preset === "today") return "Today";
  if (preset !== "custom") return `Last ${preset} days`;
  const day = (value: string) => (value ? dayMonth.format(new Date(dayStart(value))) : "…");
  return range.fromDay === range.toDay
    ? day(range.fromDay)
    : `${day(range.fromDay)} – ${day(range.toDay)}`;
}
