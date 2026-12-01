"use client";
import { useId, type ReactNode } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import type { Change } from "@/lib/dashboard-series";
import { cn } from "@/lib/utils";
import type { Hue } from "./series";

/** A period figure: its exact value, the change against the previous period, and its trend. */
export interface StatementFigure {
  id: string;
  label: string;
  value: ReactNode;
  /** The tile's badge icon. */
  icon: LucideIcon;
  /** The icon's colour, by what the figure is. Red only for a count of failures. */
  hue: Hue;
  /** The list behind the figure, when it has one. */
  href?: string;
  /** One short line: what it counts, its base, a caveat. */
  note?: string;
  /** Turns the note red: something in the figure needs a look. */
  warn?: boolean;
  change?: Change | null;
  /** Which way is better: money and rates up, waiting times down. */
  good?: "up" | "down";
  /** Per bucket; kept for callers, the plain tile draws no trend line. */
  trend?: { now: readonly (number | null)[]; before?: readonly (number | null)[] };
}

/**
 * The icon square: a soft tint per kind of figure with the icon in a deeper shade of it, so a row
 * of cards reads at a glance (money blue, success green, rates violet, time and counts peach or
 * amber) without out-shouting the figures. Red is only for failures. Every icon keeps 4:1 or
 * more against its tint. The icon is decoration; the label names the figure.
 */
const ICON: Record<Hue, string> = {
  blue: "bg-psp-pastel-sky text-psp-signal ring-psp-signal/15",
  teal: "bg-psp-pastel-mint text-psp-success ring-psp-success/15",
  violet: "bg-psp-pastel-lilac text-psp-pop-lilac ring-psp-pop-lilac/15",
  orange: "bg-psp-pastel-peach text-psp-accent-strong ring-psp-accent-strong/15",
  amber: "bg-psp-pastel-amber text-psp-warning ring-psp-warning/15",
  grey: "bg-psp-pastel-grey text-psp-muted ring-psp-muted/15",
  red: "bg-psp-danger-soft text-psp-danger ring-psp-danger/15",
};

/**
 * How a figure moved, as a short coloured figure beside it ("+30%"): green when it moved the way
 * the business wants (`good`), red the other way, grey when flat. The comparison is read out.
 */
function ChangeText({
  change,
  good,
  against,
}: {
  change: Change;
  good: "up" | "down";
  against: string;
}) {
  const tone =
    change.direction === "flat"
      ? "text-psp-muted"
      : change.direction === good
        ? "text-psp-success"
        : "text-psp-danger";
  return (
    <span
      title={`vs ${against}`}
      className={cn("figures shrink-0 text-caption font-semibold", tone)}
    >
      {change.text}
      <span className="sr-only"> vs {against}</span>
    </span>
  );
}

/**
 * The period's figures as a row of plain white cards: a small label, the big exact figure with
 * its change beside it, an optional one-line note, and a tinted icon square on the right. The
 * period picker is the dashboard's `PeriodBar`.
 */
export function PeriodStatement({
  figures,
  against,
  label = "This period",
}: {
  figures: readonly StatementFigure[];
  /** The period compared with, e.g. "previous 7 days"; without it no figure shows a change. */
  against?: string;
  /** What the cards state, for screen readers. */
  label?: string;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="sr-only">
        {against ? `${label}, each figure against the ${against}` : label}
      </h2>
      <dl
        className={cn(
          "grid grid-cols-1 gap-4 sm:grid-cols-2",
          figures.length >= 5
            ? "xl:grid-cols-5"
            : figures.length === 4
              ? "xl:grid-cols-4"
              : "xl:grid-cols-3"
        )}
      >
        {figures.map((figure) => (
          <div
            key={figure.id}
            className="flex min-w-0 items-center gap-3.5 rounded-xl surface-paper px-4 py-3.5"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <dt className="line-clamp-2 text-caption font-medium text-psp-muted">
                {figure.href ? (
                  <Link href={figure.href} className="hover:text-primary hover:underline">
                    {figure.label}
                  </Link>
                ) : (
                  figure.label
                )}
              </dt>
              <dd className="flex min-w-0 flex-col gap-0.5">
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <span className="figures min-w-0 break-words text-title font-bold text-psp-ink">
                    {figure.value}
                  </span>
                  {figure.change && against && (
                    <ChangeText
                      change={figure.change}
                      good={figure.good ?? "up"}
                      against={against}
                    />
                  )}
                </span>
                {figure.note && (
                  <span
                    className={cn(
                      // Two lines, never a hover-only tooltip: keyboard and touch users read it too.
                      "line-clamp-2 text-caption",
                      figure.warn ? "font-semibold text-psp-danger" : "text-psp-muted"
                    )}
                  >
                    {figure.note}
                  </span>
                )}
              </dd>
            </div>
            <span
              aria-hidden="true"
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset",
                ICON[figure.hue]
              )}
            >
              <figure.icon size={18} />
            </span>
          </div>
        ))}
      </dl>
    </section>
  );
}
