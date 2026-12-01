"use client";
import { Banknote, Percent, RadioTower, Smartphone, Timer } from "lucide-react";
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
import { CARD_SURFACE } from "@/components/dashboard/surface";
import { DonutChart } from "@/components/dashboard/donut-chart";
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
import { loadDashboardAction } from "../dashboard-actions";
import { collectionsAttention } from "../dashboard-attention";
import { formatBps } from "../fee-plans";
import { REQUEST_LOOKS, type CollectionsDashboard } from "../model";

const whole = new Intl.NumberFormat("en-GB");

/**
 * COL-08: the collections dashboard at the top of the Collections home, in three bands. What
 * needs someone now; the period's statement (money collected, fees, push success, time to pay,
 * each against the previous period with its trend); then where the money came from and where
 * pushes fail. Every figure comes from the BFF, and every count opens the list that shows it.
 */
export function CollectionsDashboardView({
  initial,
  initialPeriod,
  today,
}: {
  initial: CollectionsDashboard | null;
  initialPeriod: DashboardPeriod;
  today: string;
}) {
  const { preset, setPreset, period, setPeriod, data, error, loading } = useDashboardPeriod(
    initial,
    initialPeriod,
    loadDashboardAction
  );
  const days = `from=${period.fromDay}&to=${period.toDay}`;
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
      aria-label="Collections dashboard"
      data-surface="dashboard"
      aria-busy={loading}
      className="mb-8 flex flex-col gap-5"
    >
      {/* The header already names the page; the heading stays for screen readers. */}
      <h2 className="sr-only">Collections dashboard</h2>
      <PeriodBar label={label} against={comparedWith} controls={controls} />
      {error && <DashboardError message={error} />}

      {data && (
        <div className={cn("flex flex-col gap-5 transition-opacity", loading && "opacity-60")}>
          <div className="flex flex-col gap-3">
            <AttentionList items={collectionsAttention(data)} />
            <Outbox outbox={data.outbox} />
          </div>

          <PeriodStatement figures={statement(data, days)} against={comparedWith} />

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <ChartCard
              title="Money collected"
              hue="blue"
              period={label}
              className="xl:col-span-2"
              action={{ href: `/collections/payments?${days}`, label: "View all payments" }}
            >
              <CollectedArea data={data} against={against} />
            </ChartCard>
            <ChartCard
              title="Requests by status"
              hue="violet"
              period={label}
              note="Created in the period, status now"
              action={{ href: `/collections/requests?${days}`, label: "View all requests" }}
            >
              <ByStatus data={data} days={days} />
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <ChartCard
              title="Push outcomes by paybill"
              hue="teal"
              period={label}
              note="Paid against failed, timed out and cancelled"
            >
              <PushOutcomes data={data} />
            </ChartCard>
            <ChartCard
              title="Push success by paybill"
              hue="teal"
              period={label}
              note="Paid against failed, timed out and cancelled"
            >
              <PushByPaybill data={data} days={days} />
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <ChartCard
              title="Top merchants"
              hue="orange"
              period={label}
              note="By money collected in the period"
              className="xl:col-span-2"
            >
              <TopMerchants data={data} days={days} />
            </ChartCard>
            <ChartCard
              title="Money by paybill"
              hue="amber"
              period={label}
              note="Money received in the period"
            >
              <ByPaybill data={data} days={days} />
            </ChartCard>
          </div>
        </div>
      )}
    </section>
  );
}

type Part = { data: CollectionsDashboard; days: string };

/** The period's figures in the main currency, each against the previous period. */
function statement(data: CollectionsDashboard, days: string): StatementFigure[] {
  const main = data.collected[0];
  const before = main && data.previous.collected.find((row) => row.currency === main.currency);
  const others = data.collected.length - 1;
  const { pushRate, timeToPaySeconds: time, autoMatched } = data;
  const money =
    main &&
    moneyLineColumns(
      data.series.buckets,
      data.previous.series.buckets,
      data.series.unit,
      main.currency,
      (bucket) => bucket.received
    );
  return [
    {
      id: "collected",
      label: "Collected",
      icon: Banknote,
      hue: "blue",
      href: `/collections/payments?${days}${main ? `&currency=${main.currency}` : ""}`,
      value: main ? formatMoney(main.amount, main.currency) : "Nothing yet",
      note: main
        ? `${whole.format(main.count)} payments${
            autoMatched.rateBps === null
              ? ""
              : `, ${formatBps(autoMatched.rateBps)} matched automatically`
          }${others ? `. ${others} more ${others === 1 ? "currency" : "currencies"}: see by paybill` : ""}`
        : undefined,
      change: main ? moneyChange(main.amount, before?.amount ?? "0") : null,
      trend: money && {
        now: money.map((column) => column.amount),
        before: money.map((column) => column.previous),
      },
    },
    {
      id: "fees",
      label: "Fees charged",
      icon: Percent,
      hue: "teal",
      value: main ? formatMoney(main.feeAmount, main.currency) : "—",
      note: "On money collected in the period",
      change: main ? moneyChange(main.feeAmount, before?.feeAmount ?? "0") : null,
    },
    {
      id: "push",
      label: "Push success",
      icon: Smartphone,
      hue: "violet",
      href: `/collections/requests?status=SUCCESS&${days}`,
      value: pushRate.rateBps === null ? "—" : formatBps(pushRate.rateBps),
      note:
        pushRate.rateBps === null
          ? "No push ended in the period"
          : `${whole.format(pushRate.success)} of ${whole.format(pushRate.ended)} pushes${
              smallSample(pushRate.ended) ? ", a small sample" : ""
            }`,
      change: rateChange(pushRate.rateBps, data.previous.pushRate.rateBps),
      trend: {
        now: rateLineColumns(data.series.buckets, data.series.unit, (b) => b.pushRateBps).map(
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
        : "No pushes paid in the period",
      change:
        time.p50 !== null && data.previous.timeToPaySeconds.p50 !== null
          ? countChange(time.p50, data.previous.timeToPaySeconds.p50)
          : null,
      good: "down",
    },
  ];
}

function TopMerchants({ data, days }: Part) {
  return (
    <RankedTable
      caption="Top merchants by money collected in the period"
      empty="No money collected for a merchant yet."
      columns={["Merchant", "Payments", "Collected"]}
      rows={data.topMerchants.map((row) => ({
        key: `${row.merchantId}-${row.currency}`,
        name: row.merchantName,
        href: `/collections/payments?merchant=${row.merchantId}&merchant_name=${encodeURIComponent(
          row.merchantName
        )}&currency=${row.currency}&${days}`,
        cells: [
          whole.format(row.count),
          <Money key="amount" amount={row.amount} currency={row.currency} />,
        ],
      }))}
    />
  );
}

/** Money by paybill in the main currency, as a ring; other currencies are named underneath. */
function ByPaybill({ data, days }: Part) {
  const main = data.collected[0];
  const rows = main ? data.received.filter((row) => row.currency === main.currency) : [];
  const others = [...new Set(data.received.map((row) => row.currency))].filter(
    (currency) => currency !== main?.currency
  );
  return (
    <>
      <DonutChart
        empty="No money received in the period."
        centre={{ value: main?.currency ?? "—", label: "received" }}
        slices={rows.map((row) => ({
          key: `${row.paybill.id}-${row.currency}`,
          name: `${row.paybill.shortcode}, ${row.providerName}`,
          label: `${row.paybill.shortcode}, ${row.providerName}`,
          href: `/collections/payments?paybill=${row.paybill.id}&${days}`,
          size: Number(row.amount),
          display: formatMoney(row.amount, row.currency),
        }))}
      />
      {others.length > 0 && (
        <p className="mt-3 text-note text-psp-muted">
          Also received in {others.join(", ")}:{" "}
          {data.received
            .filter((row) => row.currency !== main?.currency)
            .map((row) => `${row.paybill.shortcode} ${formatMoney(row.amount, row.currency)}`)
            .join(", ")}
        </p>
      )}
    </>
  );
}

function ByStatus({ data, days }: Part) {
  const rows = Object.entries(data.requests.byStatus)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  const looks = rows.map(([status]) => statusLook(REQUEST_LOOKS, status));
  const hues = statusHues(looks.map((look) => look.tone));
  return (
    <DonutChart
      empty="No payment requests in the period."
      centre={{ value: whole.format(data.requests.total), label: "requests" }}
      other={(rest) => whole.format(rest.reduce((sum, slice) => sum + slice.size, 0))}
      slices={rows.map(([status, count], index) => ({
        key: status,
        name: looks[index].label,
        label: looks[index].label,
        href: `/collections/requests?status=${status}&${days}`,
        size: count,
        display: whole.format(count),
        hue: hues[index],
      }))}
    />
  );
}

/** Paid against every other ending, per paybill, side by side. */
function PushOutcomes({ data }: { data: CollectionsDashboard }) {
  return (
    <GroupedBarChart
      empty="No pushes in the period."
      series={[
        { label: "Paid", hue: "teal" },
        { label: "Failed, timed out or cancelled", hue: "orange" },
      ]}
      groups={data.pushSuccess.map((row) => ({
        key: String(row.paybill.id),
        label: row.paybill.shortcode,
        a: row.success,
        b: row.failed + row.timedOut + row.cancelledByUser,
        detail: [
          { label: "Failed", value: whole.format(row.failed) },
          { label: "Timed out", value: whole.format(row.timedOut) },
          { label: "Cancelled by the customer", value: whole.format(row.cancelledByUser) },
        ],
      }))}
      caption="Pushes that ended in the period, per paybill"
    />
  );
}

function PushByPaybill({ data, days }: Part) {
  return (
    <BreakdownList
      empty="No pushes in the period."
      rows={data.pushSuccess.map((row) => {
        const ended = row.success + row.failed + row.timedOut + row.cancelledByUser;
        return {
          key: String(row.paybill.id),
          label: `${row.providerName}, paybill ${row.paybill.shortcode}`,
          href: `/collections/requests?paybill=${row.paybill.id}&${days}`,
          value: row.successRateBps === null ? "None ended" : formatBps(row.successRateBps),
          share: (row.successRateBps ?? 0) / 100,
          tone: poorRate(row.successRateBps) ? ("danger" as const) : undefined,
          detail: `${row.success} paid, ${row.failed} failed, ${row.timedOut} timed out and ${
            row.cancelledByUser
          } cancelled by the customer${ended > 0 && smallSample(ended) ? "; a small sample" : ""}`,
        };
      })}
    />
  );
}

function CollectedArea({ data, against }: { data: CollectionsDashboard; against: string }) {
  const currency = topCurrency(data.series.buckets, (bucket) => bucket.received);
  if (!currency) return <Empty>No money collected in the period.</Empty>;
  const others = new Set(
    data.series.buckets.flatMap((bucket) => bucket.received.map((item) => item.currency))
  );
  others.delete(currency);
  return (
    <MoneyAreaChart
      columns={moneyLineColumns(
        data.series.buckets,
        data.previous.series.buckets,
        data.series.unit,
        currency,
        (bucket) => bucket.received
      )}
      label="Collected"
      previousLabel={`The ${against}`}
      caption={`${currency} per ${data.series.unit}${
        others.size ? `. ${[...others].join(", ")} not charted; see by paybill` : ""
      }`}
    />
  );
}

/** A success rate low enough that its bar turns red: under 80%. */
const poorRate = (rateBps: number | null) => rateBps !== null && rateBps < 8000;

/** The spec's outbox figures (COL-08), kept to one quiet line: the service retries these. */
function Outbox({ outbox }: { outbox: Record<string, number> }) {
  const pending = outbox.PENDING ?? 0;
  const failed = outbox.FAILED ?? 0;
  return (
    <p className={cn(CARD_SURFACE, "flex items-center gap-2 px-4 py-2.5 text-note text-psp-muted")}>
      <RadioTower size={15} aria-hidden="true" className="shrink-0 text-psp-series-blue" />
      <span>
        Collection outbox: {pending} pending and{" "}
        <span className={cn(failed > 0 && "font-semibold text-psp-danger")}>{failed} failed</span>{" "}
        events still to publish. The collection service retries them; there is no list of them in
        the portal.
      </span>
    </p>
  );
}
