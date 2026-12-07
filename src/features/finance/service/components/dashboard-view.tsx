"use client";
import { Landmark, Receipt, Stamp, Wallet } from "lucide-react";
import { AttentionList } from "@/components/dashboard/attention-list";
import { ChartCard } from "@/components/dashboard/chart-card";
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
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import { MoneyAreaChart } from "@/components/dashboard/trend-charts";
import { comparisonLabel, moneyLineColumns } from "@/lib/dashboard-series";
import { formatMoney } from "@/lib/money";
import { eatDayToUtcRange } from "@/lib/time";
import { cn } from "@/lib/utils";
import { loadFinanceDashboardAction } from "../actions";
import { financeAttention, revenueCurrencies } from "../dashboard";
import { amountChange, type FinanceDashboard, type NetRevenueBucket } from "../model";

/** The dashboard's loader in the shape the shared period hook expects. */
async function loadPeriod(period: DashboardPeriod) {
  const reply = await loadFinanceDashboardAction(period);
  return reply.success
    ? { success: true, message: "OK", data: reply.data }
    : { success: false, message: reply.message, data: null };
}

const netOf = (bucket: NetRevenueBucket) =>
  bucket.netRevenue.map((item) => ({ ...item, count: 0 }));

/**
 * The Finance home, live from the ledger: what waits for finance now (breaks, findings, old
 * holds, parked forwards), then the period's revenue against the previous period of equal
 * length, then net revenue charted over the period.
 */
export function FinanceDashboardView({
  initial,
  initialPeriod,
  initialError,
  today,
}: {
  initial: FinanceDashboard | null;
  initialPeriod: DashboardPeriod;
  initialError: string | null;
  today: string;
}) {
  const { preset, setPreset, period, setPeriod, data, error, loading } = useDashboardPeriod(
    initial,
    initialPeriod,
    loadPeriod,
    "today",
    initialError
  );
  const against = previousPeriodLabel(period);
  const label = periodLabel(preset, period);
  // Names where the previous period was cut, should the service compare to the same elapsed time.
  const comparedWith = data
    ? comparisonLabel(
        against,
        data.previousPeriod,
        eatDayToUtcRange(period.fromDay, period.toDay).from
      )
    : against;

  return (
    <section
      aria-label="Finance dashboard"
      data-surface="dashboard"
      aria-busy={loading}
      className="flex flex-col gap-5"
    >
      <h2 className="sr-only">Finance dashboard</h2>
      <PeriodBar
        label={label}
        against={comparedWith}
        controls={
          <PeriodControls
            today={today}
            preset={preset}
            setPreset={setPreset}
            period={period}
            setPeriod={setPeriod}
            loading={loading}
          />
        }
      />
      {error && <DashboardError message={error} />}

      {data && (
        <div className={cn("flex flex-col gap-5 transition-opacity", loading && "opacity-60")}>
          <AttentionList items={financeAttention(data)} />
          <PeriodStatement figures={figures(data)} against={comparedWith} />
          <ChartCard
            title="Net revenue"
            hue="blue"
            period={label}
            note="Fee revenue less provider fees"
            action={{
              href: `/finance/revenue?from=${period.fromDay}&to=${period.toDay}`,
              label: "View revenue",
            }}
          >
            <NetRevenueChart data={data} against={against} />
          </ChartCard>
        </div>
      )}
    </section>
  );
}

/** The period's revenue in its leading currency, each figure against the previous period. */
function figures(data: FinanceDashboard): StatementFigure[] {
  const { main, now, before, others } = revenueCurrencies(data);
  const currency = main?.currency ?? "";
  const money = (amount: string | undefined) => (now ? formatMoney(amount ?? "0", currency) : "—");
  const href = "/finance/revenue";
  const trend = main
    ? moneyLineColumns(data.series, data.previousSeries, data.unit, currency, netOf)
    : null;
  const otherNote = others.length ? `. Also ${others.join(", ")} in revenue` : "";
  return [
    {
      id: "net",
      label: "Net revenue",
      icon: Wallet,
      hue: "blue",
      href,
      value: now ? formatMoney(now.netRevenue, currency) : "Nothing yet",
      note: `Fee revenue less provider fees${otherNote}`,
      warn: Boolean(now && now.netRevenue.startsWith("-")),
      change: amountChange(now?.netRevenue ?? "0.00", before?.netRevenue, { positiveBase: true }),
      trend: trend
        ? {
            now: trend.map((column) => column.amount),
            before: trend.map((column) => column.previous),
          }
        : undefined,
    },
    {
      id: "fees",
      label: "Fee revenue",
      icon: Receipt,
      hue: "teal",
      href,
      value: money(now?.feeRevenue),
      note: "What the fee accounts earned",
      change: amountChange(now?.feeRevenue ?? "0.00", before?.feeRevenue),
    },
    {
      id: "provider",
      label: "Provider fees",
      icon: Landmark,
      hue: "orange",
      href,
      value: money(now?.providerFeeExpense),
      note: "What providers charged",
      change: amountChange(now?.providerFeeExpense ?? "0.00", before?.providerFeeExpense),
      good: "down",
    },
    {
      id: "duty",
      label: "Excise duty accrued",
      icon: Stamp,
      hue: "violet",
      href,
      value: money(now?.exciseDuty),
      note: now
        ? `Partner commission ${formatMoney(now.partnerCommission, currency)}`
        : "Owed on fees",
      change: amountChange(now?.exciseDuty ?? "0.00", before?.exciseDuty),
      good: "down",
    },
  ];
}

function NetRevenueChart({ data, against }: { data: FinanceDashboard; against: string }) {
  const { main, now, others } = revenueCurrencies(data);
  if (!main || (!now && !data.previousRevenue.length))
    return <Empty>Nothing earned or charged in the period.</Empty>;
  return (
    <MoneyAreaChart
      columns={moneyLineColumns(data.series, data.previousSeries, data.unit, main.currency, netOf)}
      label="Net revenue"
      previousLabel={`The ${against}`}
      caption={`${main.currency} per ${data.unit}, fee revenue less provider fees${
        others.length ? `. ${others.join(", ")} not charted; see revenue` : ""
      }`}
    />
  );
}
