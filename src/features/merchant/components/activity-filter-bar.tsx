"use client";
import { PeriodBar, RefreshButton } from "@/components/dashboard/dashboard-parts";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import {
  againstName,
  MAX_OVERVIEW_DAYS,
  OVERVIEW_PRESETS,
  periodName,
  utcToday,
} from "@/lib/day-range";
import { useMerchantActivity } from "./activity-context";

/**
 * The Overview tab's period filter (MER-01): today, the last 3, 7, 30 or 90 days, or a custom
 * range. Sits below the breadcrumb, before the static balance cards, as a compact control rather
 * than a full-width bar; stays visible switching tabs, even though only the Overview tab shows the
 * period cards and charts it drives.
 */
export function MerchantActivityFilterBar() {
  const { data, error, pending, choice, range, reload, choose, pickRange } = useMerchantActivity();

  const against = data ? againstName(data.period) : "previous period";
  const period = data ? periodName(data.preset, data.period) : "This period";

  return (
    <div className="mb-5 inline-flex w-fit max-w-full flex-col gap-3">
      <PeriodBar
        label={period}
        against={against}
        caption={null}
        controls={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedFilter
              look="capsule"
              label="Period"
              value={choice}
              onChange={choose}
              options={OVERVIEW_PRESETS.map((value) => ({
                value,
                label:
                  value === "today" ? "Today" : value === "custom" ? "Custom" : `${value} days`,
              }))}
            />
            {choice === "custom" && (
              <DateRangePicker
                compact
                value={{ from: range.fromDay, to: range.toDay }}
                onChange={pickRange}
                maxDays={MAX_OVERVIEW_DAYS}
                hint={`UTC days, up to ${MAX_OVERVIEW_DAYS} · up to ${utcToday()}`}
                busy={pending}
              />
            )}
            <RefreshButton onClick={reload} busy={pending} />
          </div>
        }
      />
      {error && (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="outline" size="sm" onClick={reload}>
              Try again
            </Button>
          }
        >
          {error}
        </AlertBanner>
      )}
    </div>
  );
}
