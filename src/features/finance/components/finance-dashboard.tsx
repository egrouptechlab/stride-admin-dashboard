"use client";
import { Landmark, Receipt, Wallet } from "lucide-react";
import {
  DashboardError,
  Empty,
  PeriodBar,
  PeriodControls,
  periodLabel,
  previousPeriodLabel,
  useDashboardPeriod,
  type DashboardPeriod,
} from "@/components/dashboard/dashboard-parts";
import { AttentionList } from "@/components/dashboard/attention-list";
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import { ChartCard } from "@/components/dashboard/chart-card";
import { DonutChart } from "@/components/dashboard/donut-chart";
import { MoneyAreaChart } from "@/components/dashboard/trend-charts";
import { comparisonLabel, moneyChange, moneyLineColumns } from "@/lib/dashboard-series";
import { formatMoney } from "@/lib/money";
import { eatDayToUtcRange } from "@/lib/time";
import { cn } from "@/lib/utils";
import { netRevenueChange, revenueHref, revenueTiles, type FinanceDashboard } from "../dashboard";
import { loadFinanceDashboardAction } from "../dashboard-actions";
import { financeAttention } from "../dashboard-attention";

/**
 * FIN-09: the finance dashboard at the top of the Finance home. The period's revenue (FIN-08's
 * figures) against the previous period, and what waits for finance now: reconciliation breaks,
 * adjustments to approve, expired holds and money left in float in transit. Every figure comes
 * from the BFF and opens the screen where finance acts on it.
 */
export function FinanceDashboardView({
  initial,
  initialPeriod,
  today,
}: {
  initial: FinanceDashboard | null;
  initialPeriod: DashboardPeriod;
  today: string;
}) {
  const { preset, setPreset, period, setPeriod, data, error, loading } = useDashboardPeriod(
    initial,
    initialPeriod,
    loadFinanceDashboardAction
  );
  const against = previousPeriodLabel(period);
  const label = periodLabel(preset, period);
  // While the period runs, the BFF compares with the previous one to the same elapsed time.
  const comparedWith = data
    ? comparisonLabel(against, data.previous, eatDayToUtcRange(period.fromDay, period.toDay).from)
    : against;
  const controls = (
    <PeriodControls
      today={today}
      preset={preset}
      setPreset={setPreset}
      period={period}
      setPeriod={setPeriod}
      loading={loading}
    />
  );

  return (
    <section
      aria-label="Finance dashboard"
      data-surface="dashboard"
      aria-busy={loading}
      className="mb-8 flex flex-col gap-5"
    >
      {/* The header already names the page; the heading stays for screen readers. */}
      <h2 className="sr-only">Finance dashboard</h2>
      <PeriodBar label={label} against={comparedWith} controls={controls} />
      {error && <DashboardError message={error} />}

      {data && (
        <div className={cn("flex flex-col gap-5 transition-opacity", loading && "opacity-60")}>
          <AttentionList items={financeAttention(data)} />
          <PeriodStatement figures={statement(data, period)} against={comparedWith} />
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <ChartCard
              title="Net revenue"
              hue="blue"
              period={label}
              note="Fees less provider charges"
              className="xl:col-span-2"
              action={{ href: revenueHref(period), label: "View revenue and costs" }}
            >
              <NetRevenueArea data={data} against={against} />
            </ChartCard>
            <ChartCard
              title="Where fees came from"
              hue="violet"
              period={label}
              note="Fees earned in the period"
            >
              <FeeSources data={data} />
            </ChartCard>
          </div>
        </div>
      )}
    </section>
  );
}

/** The period's revenue in its main currency, each figure against the previous period. */
function statement(data: FinanceDashboard, period: DashboardPeriod): StatementFigure[] {
  const { main, before, others } = revenueTiles(data);
  const href = revenueHref(period);
  const differs = data.revenue.filter((row) => !row.matchesLedger).map((row) => row.currency);
  const net =
    main &&
    moneyLineColumns(
      data.series.buckets,
      data.previous.series.buckets,
      data.series.unit,
      main.currency,
      (bucket) => bucket.netRevenue.map((item) => ({ ...item, count: 0 }))
    );
  return [
    {
      id: "net",
      label: "Net revenue",
      icon: Wallet,
      hue: "blue",
      href,
      value: main ? formatMoney(main.netRevenue, main.currency) : "Nothing yet",
      note: [
        differs.length
          ? `Differs from the ledger in ${differs.join(", ")}`
          : "Fees less provider charges",
        others.length ? `${others.join(", ")} in revenue and costs` : "",
      ]
        .filter(Boolean)
        .join(". "),
      warn: differs.length > 0,
      change: main ? netRevenueChange(main.netRevenue, before?.netRevenue) : null,
      trend: net && {
        now: net.map((column) => column.amount),
        before: net.map((column) => column.previous),
      },
    },
    {
      id: "fees",
      label: "Fees earned",
      icon: Receipt,
      hue: "teal",
      href,
      value: main ? formatMoney(main.fees, main.currency) : "—",
      note: main
        ? `${formatMoney(main.collectionFees, main.currency)} from collections, ${formatMoney(main.payoutFees, main.currency)} from payouts`
        : "No fees in the period",
      change: main ? moneyChange(main.fees, before?.fees ?? "0") : null,
    },
    {
      id: "charges",
      label: "Provider charges",
      icon: Landmark,
      hue: "orange",
      href,
      value: main ? formatMoney(main.providerCharges, main.currency) : "—",
      note: "Charged on successful payouts",
      change: main ? moneyChange(main.providerCharges, before?.providerCharges ?? "0") : null,
      good: "down",
    },
  ];
}

function NetRevenueArea({ data, against }: { data: FinanceDashboard; against: string }) {
  const { main, others } = revenueTiles(data);
  if (!main) return <Empty>Nothing earned or charged in the period.</Empty>;
  const currency = main.currency;
  return (
    <MoneyAreaChart
      columns={moneyLineColumns(
        data.series.buckets,
        data.previous.series.buckets,
        data.series.unit,
        currency,
        (bucket) => bucket.netRevenue.map((item) => ({ ...item, count: 0 }))
      )}
      label="Net revenue"
      previousLabel={`The ${against}`}
      caption={`${currency} per ${data.series.unit}, fees less provider charges${
        others.length ? `. ${others.join(", ")} not charted; see revenue and costs` : ""
      }`}
    />
  );
}

/** The period's fees in the main currency, split between collections and payouts. */
function FeeSources({ data }: { data: FinanceDashboard }) {
  const { main, others } = revenueTiles(data);
  if (!main) return <Empty>No fees in the period.</Empty>;
  return (
    <>
      <DonutChart
        empty="No fees in the period."
        centre={{ value: main.currency, label: "in fees" }}
        slices={[
          {
            key: "collections",
            name: "Collections",
            label: "Collections",
            size: Number(main.collectionFees),
            display: formatMoney(main.collectionFees, main.currency),
            hue: "blue",
          },
          {
            key: "payouts",
            name: "Payouts",
            label: "Payouts",
            size: Number(main.payoutFees),
            display: formatMoney(main.payoutFees, main.currency),
            hue: "violet",
          },
        ]}
      />
      {others.length > 0 && (
        <p className="mt-3 text-note text-psp-muted">
          {others.join(", ")} not charted; see revenue and costs
        </p>
      )}
    </>
  );
}
