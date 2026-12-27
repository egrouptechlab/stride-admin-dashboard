"use client";
import { BanknoteArrowUp, HandCoins, type LucideIcon } from "lucide-react";
import { Empty } from "@/components/dashboard/dashboard-parts";
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import type { Hue } from "@/components/dashboard/series";
import type { ServiceRead } from "@/features/collections/service/api";
import { formatCount } from "@/features/collections/service/model";
import { countChange } from "@/lib/dashboard-series";
import { againstName } from "@/lib/day-range";
import { formatMoney } from "@/lib/money";
import type { MerchantActivity, PeriodTotal } from "../model";
import { useMerchantActivity } from "./activity-context";
import { MerchantStatusCharts } from "./status-charts";

/** "From the newest 1,000 of 3,210 payouts", when the rows read are only part of the period. */
function coverageNote([read, total]: readonly [number, number], what: string): string | null {
  return read < total
    ? `From the newest ${formatCount(read)} of ${formatCount(total)} ${what}`
    : null;
}

function countFigure(
  period: ServiceRead<PeriodTotal>,
  options: { id: string; icon: LucideIcon; hue: Hue; label: string; href: string }
): StatementFigure {
  if (!period.ok)
    return { ...options, value: "Unavailable", note: period.error.message, warn: true };
  return {
    ...options,
    value: formatCount(period.data.count),
    change: countChange(period.data.count, period.data.previousCount),
  };
}

function amountFigures(
  period: ServiceRead<PeriodTotal>,
  options: {
    idPrefix: string;
    icon: LucideIcon;
    hue: Hue;
    label: string;
    href: string;
    what: string;
    none: string;
  }
): StatementFigure[] {
  const { idPrefix, icon, hue, label, href, what, none } = options;
  if (!period.ok)
    return [
      {
        id: `${idPrefix}-amount`,
        icon,
        hue,
        label,
        href,
        value: "Unavailable",
        note: period.error.message,
        warn: true,
      },
    ];
  const { amounts, coverage } = period.data;
  const partial = coverageNote(coverage, what);
  if (amounts.length === 0)
    return [{ id: `${idPrefix}-amount`, icon, hue, label, href, value: "—", note: none }];
  return amounts.map((entry) => ({
    id: `${idPrefix}-amount-${entry.currencyCode}`,
    icon,
    hue,
    label: amounts.length > 1 ? `${entry.currencyCode} ${label.toLowerCase()}` : label,
    href,
    value: formatMoney(entry.amount, entry.currencyCode),
    note: partial ?? undefined,
    warn: Boolean(partial),
  }));
}

function figures(data: MerchantActivity): StatementFigure[] {
  return [
    countFigure(data.payouts, {
      id: "payouts-count",
      icon: BanknoteArrowUp,
      hue: "violet",
      label: "Payouts",
      href: "/merchant/payouts",
    }),
    ...amountFigures(data.payouts, {
      idPrefix: "payouts",
      icon: BanknoteArrowUp,
      hue: "blue",
      label: "Total payout amount",
      href: "/merchant/payouts",
      what: "payouts",
      none: "No payouts in this period",
    }),
    countFigure(data.collections, {
      id: "collections-count",
      icon: HandCoins,
      hue: "amber",
      label: "Collections",
      href: "/merchant/collections",
    }),
    ...amountFigures(data.collections, {
      idPrefix: "collections",
      icon: HandCoins,
      hue: "teal",
      label: "Total collection amount",
      href: "/merchant/collections",
      what: "collections",
      none: "No collections in this period",
    }),
  ];
}

/**
 * The Overview tab's period cards and charts (MER-01): payouts and collections for whatever
 * period `MerchantActivityFilterBar` (above the static balance cards) has chosen, against the same
 * number of days before — counts from each service's own exact totals, money summed over the rows
 * actually read for the period (never estimated; the figure says when that's only part of it), and
 * each side's own status breakdown for the same period.
 */
export function MerchantActivityView() {
  const { data } = useMerchantActivity();
  if (!data) return <Empty tone="error">Couldn&apos;t load the activity</Empty>;
  const against = againstName(data.period);
  return (
    <>
      <PeriodStatement figures={figures(data)} against={against} />
      <MerchantStatusCharts
        payoutsByStatus={data.payoutsByStatus}
        collectionsByStatus={data.collectionsByStatus}
      />
    </>
  );
}
