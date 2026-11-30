"use client";
import Link from "next/link";
import { CircleCheck, Receipt, Send, Timer } from "lucide-react";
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
import { GroupedBarChart } from "@/components/dashboard/bar-chart";
import { BreakdownList } from "@/components/dashboard/breakdown-list";
import { ChartCard } from "@/components/dashboard/chart-card";
import { DonutChart } from "@/components/dashboard/donut-chart";
import { shareOf } from "@/components/dashboard/metrics";
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import { RankedTable } from "@/components/dashboard/ranked-table";
import { statusHues } from "@/components/dashboard/series";
import { MoneyAreaChart } from "@/components/dashboard/trend-charts";
import { Money } from "@/components/ui/money";
import {
  comparisonLabel,
  countChange,
  formatSeconds,
  moneyChange,
  moneyLineColumns,
  rateChange,
  rateLineColumns,
  smallSample,
  topCurrency,
} from "@/lib/dashboard-series";
import { formatMoney } from "@/lib/money";
import { statusLook } from "@/lib/status";
import { eatDayToUtcRange } from "@/lib/time";
import { cn } from "@/lib/utils";
import { formatBps } from "@/features/collections/fee-plans";
import { loadPayoutDashboardAction } from "../dashboard-actions";
import { payoutAttention } from "../dashboard-attention";
import { PAYOUT_LOOKS, RAIL_LABELS, labelOf, type PayoutsDashboard } from "../model";

const whole = new Intl.NumberFormat("en-GB");

/**
 * PAY-11: the payouts dashboard at the top of the Payouts home, in three bands. What needs the
 * payout team now (approvals, the attention reasons, screening, float, dead webhooks); the
 * period's statement (paid out, fees, success, time to pay, each against the previous period
 * with its trend); then where the money went and what went wrong. Every figure comes from the
 * BFF, and every count opens the list that shows it.
 */
export function PayoutsDashboardView({
  initial,
  initialPeriod,
  today,
}: {
  initial: PayoutsDashboard | null;
  initialPeriod: DashboardPeriod;
  today: string;
}) {
  const { preset, setPreset, period, setPeriod, data, error, loading } = useDashboardPeriod(
    initial,
    initialPeriod,
    loadPayoutDashboardAction
  );
  const days = `from=${period.fromDay}&to=${period.toDay}`;
  const list = (filters = "") => `/payouts/list?${filters ? `${filters}&` : ""}${days}`;
  const label = periodLabel(preset, period);
  const against = previousPeriodLabel(period);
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
      aria-label="Payouts dashboard"
      data-surface="dashboard"
      aria-busy={loading}
      className="mb-8 flex flex-col gap-5"
    >
      {/* The header already names the page; the heading stays for screen readers. */}
      <h2 className="sr-only">Payouts dashboard</h2>
      <PeriodBar label={label} against={comparedWith} controls={controls} />
      {error && <DashboardError message={error} />}

      {data && (
        <div className={cn("flex flex-col gap-5 transition-opacity", loading && "opacity-60")}>
          <AttentionList items={payoutAttention(data)} />

          <PeriodStatement figures={statement(data, list)} against={comparedWith} />

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <ChartCard
              title="Money paid out"
              hue="blue"
              period={label}
              className="xl:col-span-2"
              action={{ href: list("status=SUCCESS"), label: "View paid payouts" }}
            >
              <PaidArea data={data} against={against} />
            </ChartCard>
            <ChartCard
              title="Payouts by status"
              hue="violet"
              period={label}
              note="Created in the period, status now"
              action={{ href: list(), label: "View all payouts" }}
            >
              <ByStatus data={data} list={list} />
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <ChartCard
              title="Outcomes by provider"
              hue="teal"
              period={label}
              note="Paid against failed and returned"
            >
              <ProviderOutcomes data={data} />
            </ChartCard>
            <ChartCard
              title="Success by provider"
              hue="teal"
              period={label}
              note="Paid against failed and returned"
            >
              <ByProvider data={data} list={list} />
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <ChartCard
              title="Top merchants"
              hue="orange"
              period={label}
              note="By money paid out in the period"
              className="xl:col-span-2"
            >
              <TopMerchants data={data} list={list} />
            </ChartCard>
            <ChartCard title="By rail" hue="amber" period={label} note="Rail of the latest attempt">
              <ByRail data={data} list={list} />
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <ChartCard
              title="Top failure codes"
              hue="red"
              period={label}
              note="Failed and returned, in the period"
            >
              <FailureCodes data={data} list={list} />
            </ChartCard>
            {data.paidOut.length > 1 && (
              <ChartCard
                title="By currency"
                hue="blue"
                period={label}
                note="Paid out in the period"
              >
                <ByCurrency data={data} list={list} />
              </ChartCard>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

type Part = { data: PayoutsDashboard; list: (filters?: string) => string };

/** The period's figures in the main currency, each against the previous period. */
function statement(data: PayoutsDashboard, list: Part["list"]): StatementFigure[] {
  const main = data.paidOut[0];
  const before = main && data.previous.paidOut.find((row) => row.currency === main.currency);
  const others = data.paidOut.length - 1;
  const { completionSeconds: time, successRate: rate } = data;
  const money =
    main &&
    moneyLineColumns(
      data.series.buckets,
      data.previous.series.buckets,
      data.series.unit,
      main.currency,
      (bucket) => bucket.paid
    );
  return [
    {
      id: "paid",
      label: "Paid out",
      icon: Send,
      hue: "blue",
      href: main ? list(`status=SUCCESS&currency=${main.currency}`) : list("status=SUCCESS"),
      value: main ? formatMoney(main.amount, main.currency) : "Nothing yet",
      note: `${whole.format(main?.count ?? 0)} paid of ${whole.format(data.payouts.total)} created${
        others
          ? `. ${others} more ${others === 1 ? "currency" : "currencies"}: see by currency`
          : ""
      }`,
      change: main ? moneyChange(main.amount, before?.amount ?? "0") : null,
      trend: money && {
        now: money.map((column) => column.amount),
        before: money.map((column) => column.previous),
      },
    },
    {
      id: "fees",
      label: "Fees charged",
      icon: Receipt,
      hue: "teal",
      value: main ? formatMoney(main.feeAmount, main.currency) : "—",
      note: "On payouts paid in the period",
      change: main ? moneyChange(main.feeAmount, before?.feeAmount ?? "0") : null,
    },
    {
      id: "success",
      label: "Success rate",
      icon: CircleCheck,
      hue: "violet",
      href: list("status=SUCCESS"),
      value: rate.rateBps === null ? "—" : formatBps(rate.rateBps),
      note:
        rate.rateBps === null
          ? "No payouts ended yet"
          : `${whole.format(rate.success)} of ${whole.format(rate.ended)} ended${
              smallSample(rate.ended) ? ", a small sample" : ""
            }`,
      change: rateChange(rate.rateBps, data.previous.successRate.rateBps),
      trend: {
        now: rateLineColumns(data.series.buckets, data.series.unit, (b) => b.successRateBps).map(
          (column) => column.rate
        ),
      },
    },
    {
      id: "time",
      label: "Time to pay, median",
      icon: Timer,
      hue: "orange",
      value: formatSeconds(time.p50),
      note: time.count
        ? `95% within ${formatSeconds(time.p95)}, ${whole.format(time.count)} paid${
            smallSample(time.count) ? ", a small sample" : ""
          }`
        : "No paid payouts in the period",
      change:
        time.p50 !== null && data.previous.completionSeconds.p50 !== null
          ? countChange(time.p50, data.previous.completionSeconds.p50)
          : null,
      good: "down",
    },
  ];
}

function PaidArea({ data, against }: { data: PayoutsDashboard; against: string }) {
  const currency = topCurrency(data.series.buckets, (bucket) => bucket.paid);
  if (!currency) return <Empty>Nothing paid out in the period.</Empty>;
  const others = new Set(
    data.series.buckets.flatMap((bucket) => bucket.paid.map((item) => item.currency))
  );
  others.delete(currency);
  return (
    <MoneyAreaChart
      columns={moneyLineColumns(
        data.series.buckets,
        data.previous.series.buckets,
        data.series.unit,
        currency,
        (bucket) => bucket.paid
      )}
      label="Paid out"
      previousLabel={`The ${against}`}
      caption={`${currency} per ${data.series.unit}${
        others.size ? `. ${[...others].join(", ")} not charted; see by currency` : ""
      }`}
    />
  );
}

function TopMerchants({ data, list }: Part) {
  return (
    <RankedTable
      caption="Top merchants by money paid out in the period"
      empty="Nothing paid out in the period."
      columns={["Merchant", "Payouts", "Paid out"]}
      rows={data.topMerchants.map((row) => ({
        key: `${row.merchantId}-${row.currency}`,
        name: row.merchantName,
        href: list(`status=SUCCESS&merchant=${row.merchantId}&currency=${row.currency}`),
        cells: [
          whole.format(row.count),
          <Money key="amount" amount={row.amount} currency={row.currency} />,
        ],
      }))}
    />
  );
}

function ByRail({ data, list }: Part) {
  const total = data.payouts.byRail.reduce((sum, row) => sum + row.count, 0);
  return (
    <DonutChart
      empty="No payouts sent to a provider in the period."
      centre={{ value: whole.format(total), label: "sent" }}
      other={(rest) => whole.format(rest.reduce((sum, slice) => sum + slice.size, 0))}
      slices={data.payouts.byRail.map((row) => ({
        key: row.rail,
        name: labelOf(RAIL_LABELS, row.rail),
        label: labelOf(RAIL_LABELS, row.rail),
        href: list(`rail=${row.rail}`),
        size: row.count,
        display: whole.format(row.count),
      }))}
    />
  );
}

function ByStatus({ data, list }: Part) {
  const rows = Object.entries(data.payouts.byStatus)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  const looks = rows.map(([status]) => statusLook(PAYOUT_LOOKS, status));
  const hues = statusHues(looks.map((look) => look.tone));
  return (
    <DonutChart
      empty="No payouts in the period."
      centre={{ value: whole.format(data.payouts.total), label: "payouts" }}
      other={(rest) => whole.format(rest.reduce((sum, slice) => sum + slice.size, 0))}
      slices={rows.map(([status, count], index) => ({
        key: status,
        name: looks[index].label,
        label: looks[index].label,
        href: list(`status=${status}`),
        size: count,
        display: whole.format(count),
        hue: hues[index],
      }))}
    />
  );
}

/** Paid against failed and returned, per provider, side by side. */
function ProviderOutcomes({ data }: { data: PayoutsDashboard }) {
  return (
    <GroupedBarChart
      empty="No payouts sent to a provider in the period."
      series={[
        { label: "Paid", hue: "teal" },
        { label: "Failed or returned", hue: "orange" },
      ]}
      groups={data.providerSuccess.map((row) => ({
        key: String(row.provider.id),
        label: row.provider.name,
        a: row.success,
        b: row.failed + row.returned,
        detail: [
          { label: "Failed", value: whole.format(row.failed) },
          { label: "Returned", value: whole.format(row.returned) },
          { label: "Unknown", value: whole.format(row.unknown) },
        ],
      }))}
      caption="Payouts that ended in the period, per provider"
    />
  );
}

function ByCurrency({ data, list }: Part) {
  return (
    <BreakdownList
      empty="Nothing paid out in the period."
      rows={data.paidOut.map((row) => ({
        key: row.currency,
        label: row.currency,
        href: list(`status=SUCCESS&currency=${row.currency}`),
        value: <Money amount={row.amount} currency={row.currency} />,
        // Each currency is its own whole: amounts in different currencies don't add up.
        share: 100,
        detail: (
          <>
            {whole.format(row.count)} payouts,{" "}
            <Money amount={row.feeAmount} currency={row.currency} /> in fees
          </>
        ),
      }))}
    />
  );
}

function ByProvider({ data, list }: Part) {
  return (
    <BreakdownList
      empty="No payouts sent to a provider in the period."
      rows={data.providerSuccess.map((row) => {
        const ended = row.success + row.failed + row.returned;
        const provider = `provider=${row.provider.id}`;
        const count = (status: string, value: number, word: string) => (
          <Link
            href={list(`${provider}&status=${status}`)}
            className="text-primary hover:underline"
          >
            {value} {word}
          </Link>
        );
        return {
          key: String(row.provider.id),
          label: row.provider.name,
          href: list(provider),
          value: row.successRateBps === null ? "None ended" : formatBps(row.successRateBps),
          share: (row.successRateBps ?? 0) / 100,
          tone:
            row.successRateBps !== null && row.successRateBps < 8000
              ? ("danger" as const)
              : undefined,
          detail: (
            <>
              {count("SUCCESS", row.success, "paid")}, {count("FAILED", row.failed, "failed")},{" "}
              {count("RETURNED", row.returned, "returned")} and{" "}
              {count("UNKNOWN", row.unknown, "unknown")}
              {ended > 0 && smallSample(ended) ? "; a small sample" : ""}
            </>
          ),
        };
      })}
    />
  );
}

function FailureCodes({ data, list }: Part) {
  const top = Math.max(0, ...data.failureCodes.map((row) => row.count));
  return (
    <BreakdownList
      empty="No failed or returned payouts in the period."
      rows={data.failureCodes.map((row) => ({
        key: row.failureCode,
        label: <span className="font-mono text-note">{row.failureCode}</span>,
        href: list(`failure=${row.failureCode}`),
        value: whole.format(row.count),
        share: shareOf(row.count, top),
        tone: "danger" as const,
      }))}
    />
  );
}
