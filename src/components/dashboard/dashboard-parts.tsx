"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Minus,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { STAT_TONES, type StatTone } from "@/components/data-table/list-stats";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import type { Change } from "@/lib/dashboard-series";
import { cn } from "@/lib/utils";

/*
 * The parts the workspace dashboards share (COL-08, PAY-11): figure tiles that open their lists,
 * titled panels and the period picker. Figures always come from the BFF; nothing here adds up.
 */

/** Inclusive EAT calendar days, `YYYY-MM-DD`. */
export interface DashboardPeriod {
  fromDay: string;
  toDay: string;
}
type Preset = "today" | "7" | "30" | "custom";

/** `day` moved by `days` (negative for earlier), on the calendar: no time zones involved. */
export function shiftDay(day: string, days: number) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/** "previous day", "previous 7 days": the period a comparison is against. */
export function previousPeriodLabel(period: DashboardPeriod) {
  const days =
    (Date.parse(`${period.toDay}T00:00:00Z`) - Date.parse(`${period.fromDay}T00:00:00Z`)) /
      86_400_000 +
    1;
  return days === 1 ? "previous day" : `previous ${days} days`;
}

/**
 * How a figure moved against the previous period. Green when it moved the way the business wants
 * (`good`), red when it moved the other way; the words carry the meaning, not the colour alone.
 */
function ChangeLine({
  change,
  good,
  against,
}: {
  change: Change;
  good: "up" | "down";
  against: string;
}) {
  const Icon =
    change.direction === "up" ? TrendingUp : change.direction === "down" ? TrendingDown : Minus;
  const tone =
    change.direction === "flat"
      ? "text-psp-muted"
      : change.direction === good
        ? "text-psp-success"
        : "text-psp-danger";
  return (
    <span className={cn("flex items-center gap-1 text-[12.5px] font-semibold", tone)}>
      <Icon size={14} aria-hidden="true" />
      {change.text}
      <span className="font-normal text-psp-muted">vs {against}</span>
    </span>
  );
}

const tileClass =
  "card-shade flex items-center gap-4 rounded-2xl border border-psp-line bg-linear-to-br to-white to-75% px-5 py-4";

/**
 * A dashboard figure. With `href` it is the link to its list (every count opens the list behind
 * it); without, it is a statistic that has no list of its own.
 */
export function FigureTile({
  href,
  icon: Icon,
  label,
  value,
  note,
  warn = false,
  tone = "brand",
  change,
  good = "up",
  against,
}: {
  /** Against the previous period of equal length; null or absent when there is none. */
  change?: Change | null;
  /** Which way is better for the business: money and rates up, waiting times down. */
  good?: "up" | "down";
  /** The period compared with, e.g. "previous 7 days". */
  against?: string;
  href?: string;
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  note?: string;
  warn?: boolean;
  /** What the figure counts, as on list stat tiles. */
  tone?: StatTone;
}) {
  const body = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "hidden size-11 shrink-0 items-center justify-center rounded-full bg-white ring-1 sm:flex",
          STAT_TONES[tone].icon
        )}
      >
        <Icon size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[13px] text-psp-body">{label}</span>
        <strong className="font-heading text-[26px] leading-tight font-bold tabular-nums text-psp-ink">
          {value}
        </strong>
        {note && (
          <span
            className={cn(
              "text-[12.5px]",
              warn ? "flex items-center gap-1 font-semibold text-psp-danger" : "text-psp-body"
            )}
          >
            {warn && <AlertTriangle size={13} aria-hidden="true" />}
            {note}
          </span>
        )}
        {change && against && <ChangeLine change={change} good={good} against={against} />}
      </span>
    </>
  );
  if (!href) return <div className={cn(tileClass, STAT_TONES[tone].card)}>{body}</div>;
  return (
    <Link
      href={href}
      className={cn(
        tileClass,
        "group transition-shadow hover:border-psp-brand-line hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary",
        STAT_TONES[tone].card
      )}
    >
      {body}
      <ArrowRight
        size={16}
        aria-hidden="true"
        className="shrink-0 text-psp-faint group-hover:text-primary"
      />
    </Link>
  );
}

export function Panel({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="card-shade flex flex-col gap-3 overflow-hidden rounded-2xl border border-psp-line bg-white p-5"
    >
      <div className="-mx-5 -mt-5 mb-1 flex flex-wrap items-baseline justify-between gap-2 border-b border-psp-line bg-psp-header px-5 py-3.5">
        <h3 className="font-heading text-[16px] font-bold text-psp-ink">{title}</h3>
        {note && <span className="text-[12.5px] text-psp-muted">{note}</span>}
      </div>
      {children}
    </section>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-psp-muted">{children}</p>
);

/** A row inside a panel that opens a list. */
export const rowLink =
  "flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-psp-surface";

/**
 * The dashboard's period and its figures: the first render uses the server's figures for today;
 * each change of period loads them again through `load` (a Server Action).
 */
export function useDashboardPeriod<T>(
  initial: T | null,
  initialPeriod: DashboardPeriod,
  load: (period: DashboardPeriod) => Promise<{ success: boolean; message: string; data: T | null }>
) {
  const [preset, setPreset] = useState<Preset>("today");
  const [period, setPeriod] = useState(initialPeriod);
  const [data, setData] = useState(initial);
  const [error, setError] = useState(initial ? "" : "The dashboard could not be loaded.");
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

/** Today, the last 7 or 30 days, or a custom range of EAT days. */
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
    if (next === "today") setPeriod({ fromDay: today, toDay: today });
    if (next === "7") setPeriod({ fromDay: shiftDay(today, -6), toDay: today });
    if (next === "30") setPeriod({ fromDay: shiftDay(today, -29), toDay: today });
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <SegmentedFilter
        label="Period"
        value={preset}
        onChange={choose}
        options={[
          { value: "today", label: "Today" },
          { value: "7", label: "7 days" },
          { value: "30", label: "30 days" },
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

/** The error line a dashboard shows above its last good figures. */
export const DashboardError = ({ message }: { message: string }) => (
  <p role="alert" className="rounded-xl bg-psp-danger-soft px-4 py-3 text-sm text-psp-danger">
    {message}
  </p>
);
