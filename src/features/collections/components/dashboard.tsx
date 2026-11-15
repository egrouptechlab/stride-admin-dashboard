"use client";
import {
  DashboardError,
  Empty,
  PeriodControls,
  previousPeriodLabel,
  useDashboardPeriod,
  type DashboardPeriod,
} from "@/components/dashboard/dashboard-parts";
import { AttentionList } from "@/components/dashboard/attention-list";
import { BreakdownGroup, BreakdownList } from "@/components/dashboard/breakdown-list";
import { shareOf } from "@/components/dashboard/metrics";
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import { MoneyLineChart } from "@/components/dashboard/trend-charts";
import { Panel } from "@/components/ui/panel";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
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
      aria-busy={loading}
      className="mb-8 flex flex-col gap-6"
    >
      {/* The header already names the page; the heading stays for screen readers. */}
      <h2 className="sr-only">Collections dashboard</h2>
      {error && <DashboardError message={error} />}
      {!data && controls}

      {data && (
        <div className={cn("flex flex-col gap-6 transition-opacity", loading && "opacity-60")}>
          <div className="flex flex-col gap-2">
            <AttentionList items={collectionsAttention(data)} />
            <Outbox outbox={data.outbox} />
          </div>

          <PeriodStatement
            figures={statement(data, days)}
            against={comparedWith}
            controls={controls}
            chart={<CollectedLine data={data} against={against} />}
          />

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <BreakdownGroup title="Where it came from">
              <Panel title="Top merchants" note="By money collected in the period">
                <TopMerchants data={data} days={days} />
              </Panel>
              <Panel title="By paybill" note="Money received in the period">
                <ByPaybill data={data} days={days} />
              </Panel>
              <Panel title="Payment requests by status" note="Created in the period, status now">
                <ByStatus data={data} days={days} />
              </Panel>
            </BreakdownGroup>
            <BreakdownGroup title="What went wrong">
              <Panel
                title="Push success by paybill"
                note="Paid against failed, timed out and cancelled"
              >
                <PushByPaybill data={data} days={days} />
              </Panel>
            </BreakdownGroup>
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
      value: main ? formatMoney(main.feeAmount, main.currency) : "—",
      note: "On money collected in the period",
      change: main ? moneyChange(main.feeAmount, before?.feeAmount ?? "0") : null,
    },
    {
      id: "push",
      label: "Push success",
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

/** The money collected in a currency in the period: the base a row's share is drawn against. */
const collectedIn = (data: CollectionsDashboard, currency: string) =>
  data.collected.find((row) => row.currency === currency)?.amount ?? "0";

function TopMerchants({ data, days }: Part) {
  return (
    <BreakdownList
      empty="No money collected for a merchant yet."
      rows={data.topMerchants.map((row) => ({
        key: `${row.merchantId}-${row.currency}`,
        label: row.merchantName,
        href: `/collections/payments?merchant=${row.merchantId}&merchant_name=${encodeURIComponent(
          row.merchantName
        )}&currency=${row.currency}&${days}`,
        value: <Money amount={row.amount} currency={row.currency} />,
        share: shareOf(row.amount, collectedIn(data, row.currency)),
        detail: `${whole.format(row.count)} payments`,
      }))}
    />
  );
}

function ByPaybill({ data, days }: Part) {
  return (
    <BreakdownList
      empty="No money received in the period."
      rows={data.received.map((row) => ({
        key: `${row.paybill.id}-${row.currency}`,
        label: `${row.paybill.shortcode}, ${row.providerName}`,
        href: `/collections/payments?paybill=${row.paybill.id}&${days}`,
        value: <Money amount={row.amount} currency={row.currency} />,
        share: shareOf(row.amount, collectedIn(data, row.currency)),
        detail: `${whole.format(row.count)} payments`,
      }))}
    />
  );
}

function ByStatus({ data, days }: Part) {
  const rows = Object.entries(data.requests.byStatus)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  return (
    <BreakdownList
      empty="No payment requests in the period."
      rows={rows.map(([status, count]) => {
        const look = statusLook(REQUEST_LOOKS, status);
        return {
          key: status,
          label: <StatusBadge tone={look.tone}>{look.label}</StatusBadge>,
          href: `/collections/requests?status=${status}&${days}`,
          value: whole.format(count),
          share: shareOf(count, data.requests.total),
          tone: look.tone === "danger" ? ("danger" as const) : undefined,
        };
      })}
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
          detail: `${row.success} paid, ${row.failed} failed, ${row.timedOut} timed out and ${
            row.cancelledByUser
          } cancelled by the customer${ended > 0 && smallSample(ended) ? "; a small sample" : ""}`,
        };
      })}
    />
  );
}

function CollectedLine({ data, against }: { data: CollectionsDashboard; against: string }) {
  const currency = topCurrency(data.series.buckets, (bucket) => bucket.received);
  if (!currency) return <Empty>No money collected in the period.</Empty>;
  const others = new Set(
    data.series.buckets.flatMap((bucket) => bucket.received.map((item) => item.currency))
  );
  others.delete(currency);
  return (
    <MoneyLineChart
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

/** The spec's outbox figures (COL-08), kept to one quiet line: the service retries these. */
function Outbox({ outbox }: { outbox: Record<string, number> }) {
  const pending = outbox.PENDING ?? 0;
  const failed = outbox.FAILED ?? 0;
  return (
    <p className="px-1 text-note text-psp-muted">
      Collection outbox: {pending} pending and{" "}
      <span className={cn(failed > 0 && "font-semibold text-psp-danger")}>{failed} failed</span>{" "}
      events still to publish. The collection service retries them; there is no list of them in the
      portal.
    </p>
  );
}
