"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarRange, RefreshCw, type LucideIcon } from "lucide-react";
import { StateMessage } from "@/components/ui/state-message";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { cn } from "@/lib/utils";

/*
 * The parts the workspace dashboards share (COL-08, PAY-11, FIN-09): the period, its picker and
 * the empty and error lines. Tiles are `StatTile` and panels `Panel`, as on every screen. Figures always come from the BFF; nothing here adds up.
 */

/** Inclusive EAT calendar days, `YYYY-MM-DD`. */
export interface DashboardPeriod {
  fromDay: string;
  toDay: string;
}
export type Preset = "today" | "3" | "7" | "30" | "90" | "custom";

/** The presets ending today, by their length in days, in the order the switch shows them. */
const PRESET_DAYS = [
  ["today", 1],
  ["3", 3],
  ["7", 7],
  ["30", 30],
  ["90", 90],
] as const;

/** `day` moved by `days` (negative for earlier), on the calendar: no time zones involved. */
export function shiftDay(day: string, days: number) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/** The picker's choice that shows `period`: a preset when it is one, custom otherwise. */
export function presetFor(period: DashboardPeriod, today: string): Preset {
  if (period.toDay !== today) return "custom";
  const match = PRESET_DAYS.find(([, days]) => period.fromDay === shiftDay(today, 1 - days));
  return match ? match[0] : "custom";
}

/** "previous day", "previous 7 days": the period a comparison is against. */
export function previousPeriodLabel(period: DashboardPeriod) {
  const days =
    (Date.parse(`${period.toDay}T00:00:00Z`) - Date.parse(`${period.fromDay}T00:00:00Z`)) /
      86_400_000 +
    1;
  return days === 1 ? "previous day" : `previous ${days} days`;
}

const dayMonth = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** The period as a card's corner label: "Today", "Last 7 days", "3 Nov – 24 Nov". */
export function periodLabel(preset: Preset, period: DashboardPeriod) {
  if (preset === "today") return "Today";
  if (preset !== "custom") return `Last ${preset} days`;
  const day = (value: string) => dayMonth.format(new Date(`${value}T00:00:00Z`));
  return period.fromDay === period.toDay
    ? day(period.fromDay)
    : `${day(period.fromDay)} – ${day(period.toDay)}`;
}

export const Empty = ({
  children,
  tone = "empty",
}: {
  children: ReactNode;
  /** "error" when the figures couldn't be read, not merely absent. */
  tone?: "empty" | "error";
}) => <StateMessage compact tone={tone} title={children} />;

/**
 * The dashboard's period and its figures: the first render uses the server's figures for today;
 * each change of period loads them again through `load` (a Server Action).
 */
export function useDashboardPeriod<T>(
  initial: T | null,
  initialPeriod: DashboardPeriod,
  load: (period: DashboardPeriod) => Promise<{ success: boolean; message: string; data: T | null }>,
  /** The picker's choice for `initialPeriod`, when it isn't today (a link to a range). */
  initialPreset: Preset = "today",
  /** Why the server's first read failed, in the service's words, when it said. */
  initialError?: string | null
) {
  const [preset, setPreset] = useState<Preset>(initialPreset);
  const [period, setPeriod] = useState(initialPeriod);
  const [data, setData] = useState(initial);
  const [error, setError] = useState(
    initial ? "" : initialError || "The dashboard could not be loaded."
  );
  const [loading, setLoading] = useState(false);
  const first = useRef(true);
  const loader = useRef(load);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    let active = true;
    setLoading(true);
    loader
      .current(period)
      .catch(() => null)
      .then((reply) => {
        if (!active) return;
        if (reply?.success && reply.data) {
          setData(reply.data);
          setError("");
        } else setError(reply?.message ?? "Could not load the dashboard. Try again.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);

  return { preset, setPreset, period, setPeriod, data, error, loading };
}

/** Today, the last 3, 7, 30 or 90 days, or a custom range of EAT days. */
export function PeriodControls({
  today,
  preset,
  setPreset,
  period,
  setPeriod,
  loading,
}: {
  today: string;
  preset: Preset;
  setPreset: (preset: Preset) => void;
  period: DashboardPeriod;
  setPeriod: (period: DashboardPeriod) => void;
  loading: boolean;
}) {
  const choose = (value: string) => {
    const next = value as Preset;
    setPreset(next);
    const days = PRESET_DAYS.find(([preset]) => preset === next)?.[1];
    if (days) setPeriod({ fromDay: shiftDay(today, 1 - days), toDay: today });
  };
  return (
    <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-3 md:w-auto">
      <SegmentedFilter
        look="capsule"
        label="Period"
        value={preset}
        onChange={choose}
        options={[
          ...PRESET_DAYS.map(([value]) => ({
            value,
            label: value === "today" ? "Today" : `${value} days`,
          })),
          { value: "custom", label: "Custom" },
        ]}
      />
      {preset === "custom" && (
        <DateRangePicker
          compact
          value={{ from: period.fromDay, to: period.toDay }}
          hint="days in East Africa Time"
          busy={loading}
          onChange={(range) =>
            range.from && range.to && setPeriod({ fromDay: range.from, toDay: range.to })
          }
        />
      )}
    </div>
  );
}

/**
 * The dashboard's period as its own bar at the top: what is shown and what it is compared with on
 * the left, the picker on the right. A paper strip on the mist with a signal-blue badge, so it
 * reads as the page's control row.
 */
export function PeriodBar({
  label,
  against,
  controls,
  caption,
  groupLabel = "Dashboard period",
  icon: Icon = CalendarRange,
}: {
  /** "Today", "Last 7 days". */
  label: string;
  /** Names the bar for assistive technology, when it isn't a period picker. */
  groupLabel?: string;
  /** The badge's icon; a calendar by default. */
  icon?: LucideIcon;
  /** The line under it; by default what the figures are compared with. `null` leaves it out. */
  caption?: string | null;
  /** The comparison, e.g. "previous 7 days". */
  against: string;
  controls: ReactNode;
}) {
  const subtitle = caption === null ? null : (caption ?? `Compared with the ${against}`);
  return (
    <div
      role="group"
      aria-label={groupLabel}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl surface-paper px-4 py-2.5"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-psp-signal text-white"
        >
          <Icon size={16} />
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="text-body font-semibold text-psp-ink">
            Showing {label.charAt(0).toLowerCase() + label.slice(1)}
          </span>
          {subtitle && <span className="text-caption text-psp-muted">{subtitle}</span>}
        </div>
      </div>
      {controls}
    </div>
  );
}

/**
 * A dashboard band's heading: the name of the band and, beside it, one quiet line on what it
 * shows ("As it stands now"); `aside` sits on the right (a status pill, a link).
 */
export function SectionTitle({
  id,
  title,
  subtitle,
  aside,
}: {
  id: string;
  title: string;
  subtitle?: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id={id} className="font-heading text-heading font-bold text-psp-ink">
        {title}
        {subtitle && (
          <span className="ml-2.5 text-note font-normal text-psp-muted">{subtitle}</span>
        )}
      </h2>
      {aside}
    </div>
  );
}

/** The error line a dashboard shows above its last good figures. */
export const DashboardError = ({ message }: { message: string }) => (
  <p role="alert" className="rounded-xl bg-psp-danger-soft px-4 py-3 text-body text-psp-danger">
    {message}
  </p>
);

/**
 * A dashboard's refresh: a round icon button beside the period switch. The icon spins while the
 * figures load; the name is read out and shown on hover.
 */
export function RefreshButton({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      title={busy ? "Refreshing…" : "Refresh"}
      className="flex size-9 shrink-0 items-center justify-center rounded-full border border-psp-paper-line bg-white text-psp-body shadow-[0_1px_2px_rgb(26_29_46/0.05)] transition-colors hover:border-psp-signal hover:text-psp-signal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-psp-signal disabled:cursor-wait"
    >
      <RefreshCw size={16} aria-hidden="true" className={cn(busy && "animate-spin")} />
      <span className="sr-only">{busy ? "Refreshing" : "Refresh"}</span>
    </button>
  );
}
