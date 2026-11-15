"use client";
import Link from "next/link";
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
import { Money } from "@/components/ui/money";
import { Panel } from "@/components/ui/panel";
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
      aria-busy={loading}
      className="mb-8 flex flex-col gap-6"
    >
      {/* The header already names the page; the heading stays for screen readers. */}
      <h2 className="sr-only">Payouts dashboard</h2>
      {error && <DashboardError message={error} />}
      {!data && controls}

      {data && (
        <div className={cn("flex flex-col gap-6 transition-opacity", loading && "opacity-60")}>
          <AttentionList items={payoutAttention(data)} />

          <PeriodStatement
            figures={statement(data, list)}
            against={comparedWith}
            controls={controls}
            chart={<PaidLine data={data} against={against} />}
          />

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <BreakdownGroup title="Where it went">
              <Panel title="Top merchants" note="By money paid out in the period">
                <TopMerchants data={data} list={list} />
              </Panel>
              <Panel title="By rail" note="Rail of the latest attempt">
                <ByRail data={data} list={list} />
              </Panel>
              <Panel title="Payouts by status" note="Created in the period, status now">
                <ByStatus data={data} list={list} />
              </Panel>
              {data.paidOut.length > 1 && (
                <Panel title="By currency" note="Paid out in the period">
                  <ByCurrency data={data} list={list} />
                </Panel>
              )}
            </BreakdownGroup>
            <BreakdownGroup title="What went wrong">
              <Panel title="Success by provider" note="Paid against failed and returned">
                <ByProvider data={data} list={list} />
              </Panel>
              <Panel title="Top failure codes" note="Failed and returned, in the period">
                <FailureCodes data={data} list={list} />
              </Panel>
            </BreakdownGroup>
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
      value: main ? formatMoney(main.feeAmount, main.currency) : "—",
      note: "On payouts paid in the period",
      change: main ? moneyChange(main.feeAmount, before?.feeAmount ?? "0") : null,
    },
    {
      id: "success",
      label: "Success rate",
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

function PaidLine({ data, against }: { data: PayoutsDashboard; against: string }) {
  const currency = topCurrency(data.series.buckets, (bucket) => bucket.paid);
  if (!currency) return <Empty>Nothing paid out in the period.</Empty>;
  const others = new Set(
    data.series.buckets.flatMap((bucket) => bucket.paid.map((item) => item.currency))
  );
  others.delete(currency);
  return (
    <MoneyLineChart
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

/** Paid out in a currency in the period: the base a merchant's share is drawn against. */
const paidIn = (data: PayoutsDashboard, currency: string) =>
  data.paidOut.find((row) => row.currency === currency)?.amount ?? "0";

function TopMerchants({ data, list }: Part) {
  return (
    <BreakdownList
      empty="Nothing paid out in the period."
      rows={data.topMerchants.map((row) => ({
        key: `${row.merchantId}-${row.currency}`,
        label: row.merchantName,
        href: list(`status=SUCCESS&merchant=${row.merchantId}&currency=${row.currency}`),
        value: <Money amount={row.amount} currency={row.currency} />,
        share: shareOf(row.amount, paidIn(data, row.currency)),
        detail: `${whole.format(row.count)} payouts`,
      }))}
    />
  );
}

function ByRail({ data, list }: Part) {
  const top = Math.max(0, ...data.payouts.byRail.map((row) => row.count));
  return (
    <BreakdownList
      empty="No payouts sent to a provider in the period."
      rows={data.payouts.byRail.map((row) => ({
        key: row.rail,
        label: labelOf(RAIL_LABELS, row.rail),
        href: list(`rail=${row.rail}`),
        value: whole.format(row.count),
        // Against the largest rail: payouts with no attempt yet have no rail.
        share: shareOf(row.count, top),
      }))}
    />
  );
}

function ByStatus({ data, list }: Part) {
  const rows = Object.entries(data.payouts.byStatus)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  return (
    <BreakdownList
      empty="No payouts in the period."
      rows={rows.map(([status, count]) => {
        const look = statusLook(PAYOUT_LOOKS, status);
        return {
          key: status,
          label: <StatusBadge tone={look.tone}>{look.label}</StatusBadge>,
          href: list(`status=${status}`),
          value: whole.format(count),
          share: shareOf(count, data.payouts.total),
          tone: look.tone === "danger" ? ("danger" as const) : undefined,
        };
      })}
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
