"use client";
import { useState } from "react";
import { PeriodBar, RefreshButton } from "@/components/dashboard/dashboard-parts";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import {
  LIST_PRESET_LABELS,
  LIST_PRESETS,
  listPeriodName,
  listPresetFor,
  listPresetRange,
  type ListPreset,
  type ListRange,
} from "@/lib/list-period";

/**
 * A list page's top bar, as the Collections overview has it: what period is shown on the left,
 * the capsule switch (All, Today, 3, 7, 30, 90 days, Custom) and the round refresh on the right.
 * The range lives in the URL; `onChange` navigates, so the cards and the table follow it.
 */
export function ListPeriodBar({
  range,
  today,
  onChange,
  onRefresh,
  busy,
  all,
  caption,
  hint,
  maxDays,
  allowAll = true,
}: {
  range: ListRange;
  /** Today's day in the zone the service filters by. */
  today: string;
  onChange: (range: ListRange) => void;
  onRefresh: () => void;
  busy: boolean;
  /** What "All" shows, for the bar's title: "All payouts". */
  all: string;
  caption: string;
  /** The custom picker's note on whose days these are. */
  hint: string;
  /** The longest custom range the service takes. */
  maxDays?: number;
  /** False where the service needs a period (a statement): no "All" capsule. */
  allowAll?: boolean;
}) {
  const current = listPresetFor(range, today);
  // "Custom" shows the picker before a range is chosen; the URL decides otherwise.
  const [picking, setPicking] = useState(false);
  const choice: ListPreset = picking ? "custom" : current;

  const choose = (value: string) => {
    const preset = value as ListPreset;
    if (preset === "custom") {
      setPicking(true);
      return;
    }
    setPicking(false);
    onChange(listPresetRange(preset, today));
  };

  return (
    <div className="inline-flex w-fit max-w-full flex-col">
      <PeriodBar
        groupLabel="Period"
        label={listPeriodName(range, today, all)}
        against=""
        caption={caption}
        controls={
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <SegmentedFilter
              look="capsule"
              label="Period"
              value={choice}
              onChange={choose}
              options={LIST_PRESETS.filter(
                (value) => allowAll || value !== "all"
              ).map((value) => ({
                value,
                label: LIST_PRESET_LABELS[value],
              }))}
            />
            {choice === "custom" && (
              <DateRangePicker
                compact
                value={{ from: range.fromDay, to: range.toDay }}
                onChange={(picked) => {
                  if (!picked.from || !picked.to) return;
                  setPicking(false);
                  onChange({ fromDay: picked.from, toDay: picked.to });
                }}
                hint={hint}
                maxDays={maxDays}
                busy={busy}
              />
            )}
            <RefreshButton onClick={onRefresh} busy={busy} />
          </div>
        }
      />
    </div>
  );
}
