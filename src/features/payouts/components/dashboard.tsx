"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BadgeCheck, CircleCheck, CircleHelp, Receipt, Send, Timer } from "lucide-react";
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
import { GroupedBarChart } from "@/components/dashboard/bar-chart";
import { BreakdownList } from "@/components/dashboard/breakdown-list";
import { ChartCard, type ChartTable } from "@/components/dashboard/chart-card";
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
import { formatAmount } from "@/features/collections/service/model";
import { loadPayoutDashboardAction } from "../dashboard-actions";
import { RAIL_LABELS, labelOf, type PayoutsDashboard } from "../model";
import { PayoutStatus } from "../service/components/parts";
import type { LivePayouts } from "../service/live";
import { loadLivePayoutsAction } from "../service/live-actions";
import {
  DESTINATION_LABELS,
  PAYOUT_STATUS_LOOKS,
  defaultPayoutQuery,
  payoutHref,
  payoutListHref,
  payoutsMadeHref,
  type MadeTotal,
  showPayoutTime,
} from "../service/model";

const whole = new Intl.NumberFormat("en-GB");

/** payout-service's own figures, read again whenever the period changes. */
function useLivePayouts(initial: LivePayouts | null, period: DashboardPeriod) {
  const [live, setLive] = useState(initial);
  const [failed, setFailed] = useState(initial ? "" : "payout-service could not be reached.");
  const [loading, setLoading] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    let active = true;
    setLoading(true);
    loadLivePayoutsAction(period)
      .catch(() => null)
      .then((reply) => {
        if (!active) return;
        if (reply?.success && reply.data) {
          setLive(reply.data);
          setFailed("");
        } else {
          setLive(null);
          setFailed(reply?.message ?? "payout-service could not be reached.");
        }
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);
  const message = live?.error?.message ?? failed;
  return { live, message, loading };
}

/**
 * PAY-11: the payouts dashboard, laid out like the Collections overview: the period, the period's
 * figures (with payout-service's live count of unknown outcomes), pairs of chart cards, then the
 * latest payouts live from payout-service. Words are kept to titles and a short note; each card's
 * figures are one click from the list behind them.
 */
export function PayoutsDashboardView({
  initial,
  initialLive,
  initialPeriod,
  today,
  sample: portalSample = false,
}: {
  initial: PayoutsDashboard | null;
  initialLive: LivePayouts | null;
  /** The portal API's figures come from the mock: say so, as status and latest payouts are live. */
  sample?: boolean;
  initialPeriod: DashboardPeriod;
  today: string;
}) {
  const { preset, setPreset, period, setPeriod, data, error, loading } = useDashboardPeriod(
    initial,
    initialPeriod,
    loadPayoutDashboardAction
  );
  const { live, message: liveError, loading: liveLoading } = useLivePayouts(initialLive, period);
  // payout-service's own figures are never a sample; the portal API's are while it is the mock.
  const fromService = data?.source === "payout-service";
  const sample = portalSample && !fromService;
  const days = `from=${period.fromDay}&to=${period.toDay}`;
  const portalList = (filters = "") => `/payouts/list?${filters ? `${filters}&` : ""}${days}`;
  // payout-service's figures open its own lists: paid ones in Payouts made, the rest by status.
  const serviceList = (filters = "") => {
    const asked = new URLSearchParams(filters);
    const query = {
      ...defaultPayoutQuery(),
      merchantId: asked.get("merchant") ?? "",
      fromDay: period.fromDay,
      toDay: period.toDay,
    };
    if (asked.get("status") === "SUCCESS") return payoutsMadeHref(query);
    if (asked.has("failure")) return payoutListHref({ ...query, status: "FAILED" });
    return payoutListHref({ ...query, status: asked.get("status") ?? "" });
  };
  const list = fromService ? serviceList : portalList;
  // The live list filters by fromDay/toDay; the period's days carry over as they are.
  const liveList = (status = "") =>
    payoutListHref({
      ...defaultPayoutQuery(),
      status,
      fromDay: period.fromDay,
      toDay: period.toDay,
    });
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
      loading={loading || liveLoading}
    />
  );
  const many = data ? data.paidOut.length > 1 : false;

  const pair = "grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]";

  return (
    <section
      aria-label="Payouts dashboard"
      data-surface="dashboard"
      aria-busy={loading || liveLoading}
      className="mb-8 flex flex-col gap-5"
    >
      <h2 className="sr-only">Payouts dashboard</h2>
      <PeriodBar
        label={label}
        against={comparedWith}
        caption={sample ? `vs ${comparedWith} · Sample figures` : undefined}
        controls={controls}
      />
      {error && <DashboardError message={error} />}

      {data && (
        <div className={cn("flex flex-col gap-5 transition-opacity", loading && "opacity-60")}>
          <PeriodStatement
            figures={sample ? liveStatement(live) : statement(data, list, live)}
            against={comparedWith}
          />

          <div className={pair}>
            <ChartCard
              title="Money paid out"
              period={label}
              action={{ href: list("status=SUCCESS"), label: "View paid payouts" }}
              table={paidTable(data)}
            >
              <PaidArea data={data} against={against} />
            </ChartCard>
            <ChartCard
              title="Payouts by status"
              period={label}
              action={{ href: liveList(), label: "View payout requests" }}
              table={
                live?.byStatus && {
                  columns: ["Status", "Payouts"],
                  rows: liveStatusRows(live.byStatus).map((row) => [
                    statusLook(PAYOUT_STATUS_LOOKS, row.status).label,
                    whole.format(row.count),
                  ]),
                }
              }
            >
              <LiveByStatus live={live} error={liveError} list={liveList} />
            </ChartCard>
          </div>

          <div className={pair}>
            <ChartCard title="Providers" period={label} table={providerTable(data)}>
              <ProviderOutcomes data={data} />
            </ChartCard>
            {sample || !data.payouts.byRail ? (
              // payout-service has no rails (and the portal's are a sample): it counts where the
              // payouts went instead.
              <ChartCard
                title="Paid to"
                period={label}
                table={{
                  columns: ["Paid to", "Payouts"],
                  rows: liveDestinations(live).map((row) => [
                    labelOf(DESTINATION_LABELS, row.destinationType),
                    whole.format(row.count),
                  ]),
                }}
              >
                <LiveByDestination
                  live={live}
                  error={liveError}
                  list={(destinationType) =>
                    payoutListHref({
                      ...defaultPayoutQuery(),
                      destinationType,
                      fromDay: period.fromDay,
                      toDay: period.toDay,
                    })
                  }
                />
              </ChartCard>
            ) : (
              <ChartCard
                title="By rail"
                period={label}
                table={{
                  columns: ["Rail", "Payouts"],
                  rows: (data.payouts.byRail ?? []).map((row) => [
                    labelOf(RAIL_LABELS, row.rail),
                    whole.format(row.count),
                  ]),
                }}
              >
                <ByRail data={data} list={list} />
              </ChartCard>
            )}
          </div>

          <div className={pair}>
            <ChartCard title="Top merchants" period={label}>
              <TopMerchants data={data} list={list} />
            </ChartCard>
            <ChartCard title="Top failure codes" period={label}>
              <FailureCodes data={data} list={list} />
            </ChartCard>
          </div>

          {many && (
            <ChartCard title="By currency" period={label}>
              <ByCurrency data={data} list={list} />
            </ChartCard>
          )}
        </div>
      )}

      <ChartCard
        title="Latest payouts"
        period={label}
        action={{ href: liveList(), label: "View all payout requests" }}
        className={cn("transition-opacity", liveLoading && "opacity-60")}
      >
        <RecentPayouts live={live} error={liveError} />
      </ChartCard>
    </section>
  );
}

/** The statuses that have payouts, most first. */
const liveStatusRows = (rows: NonNullable<LivePayouts["byStatus"]>) =>
  rows.filter((row) => row.count > 0).sort((a, b) => b.count - a.count);

function LiveByStatus({
  live,
  error,
  list,
}: {
  live: LivePayouts | null;
  error: string;
  list: (status?: string) => string;
}) {
  if (!live?.byStatus) return <Empty tone="error">{error || "Couldn't load the counts."}</Empty>;
  const rows = liveStatusRows(live.byStatus);
  const looks = rows.map((row) => statusLook(PAYOUT_STATUS_LOOKS, row.status));
  const hues = statusHues(looks.map((look) => look.tone));
  const total = live.total ?? rows.reduce((sum, row) => sum + row.count, 0);
  return (
    <DonutChart
      empty="No payouts in this period."
      centre={{ value: whole.format(total), label: "payouts" }}
      other={(rest) => whole.format(rest.reduce((sum, slice) => sum + slice.size, 0))}
      slices={rows.map((row, index) => ({
        key: row.status,
        name: looks[index].label,
        label: looks[index].label,
        href: list(row.status),
        size: row.count,
        display: whole.format(row.count),
        hue: hues[index],
      }))}
    />
  );
}

/** The destination types payout-service counted payouts for in the period, largest first. */
function liveDestinations(live: LivePayouts | null) {
  return (live?.byDestination ?? [])
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);
}

/** Where the period's payouts went, live from payout-service: one slice per destination type. */
function LiveByDestination({
  live,
  error,
  list,
}: {
  live: LivePayouts | null;
  error: string;
  list: (destinationType: string) => string;
}) {
  if (!live?.byDestination)
    return <Empty tone="error">{error || "Couldn't load the counts."}</Empty>;
  const rows = liveDestinations(live);
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  return (
    <DonutChart
      empty="No payouts in this period."
      centre={{ value: whole.format(total), label: "payouts" }}
      other={(rest) => whole.format(rest.reduce((sum, slice) => sum + slice.size, 0))}
      slices={rows.map((row) => ({
        key: row.destinationType,
        name: labelOf(DESTINATION_LABELS, row.destinationType),
        label: labelOf(DESTINATION_LABELS, row.destinationType),
        href: list(row.destinationType),
        size: row.count,
        display: whole.format(row.count),
      }))}
    />
  );
}

/** The period's first payouts, one line each, each opening its record. */
function RecentPayouts({ live, error }: { live: LivePayouts | null; error: string }) {
  if (!live?.recent) return <Empty tone="error">{error || "Couldn't load payouts."}</Empty>;
  if (live.recent.length === 0) return <Empty>No payouts in this period.</Empty>;
  return (
    <ul className="-mx-2 flex flex-col divide-y divide-psp-divider">
      {live.recent.map((row) => (
        <li key={row.payoutId}>
          <Link
            href={payoutHref(row.payoutId)}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-lg px-2 py-2.5 hover:bg-psp-surface focus-visible:outline-2 focus-visible:outline-primary md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem_9rem_10rem]"
          >
            <span className="truncate font-mono text-note font-semibold text-psp-ink">
              {row.merchantTransactionId ?? row.payoutId}
            </span>
            <span className="hidden truncate text-body text-psp-body md:block">
              {row.merchantTradingName ?? (row.merchantId ? `Merchant ${row.merchantId}` : "—")}
            </span>
            <span className="figures text-right text-body font-semibold text-psp-ink">
              {row.currency ? `${row.currency} ` : ""}
              {formatAmount(row.amount)}
            </span>
            <span className="hidden md:block">
              <PayoutStatus status={row.status} />
            </span>
            <span className="hidden whitespace-nowrap text-right text-note text-psp-muted md:block">
              {showPayoutTime(row.submittedAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "Money paid out" as rows: each bucket, this period and the previous one. */
function paidTable(data: PayoutsDashboard): ChartTable | null {
  const currency = topCurrency(data.series.buckets, (bucket) => bucket.paid);
  if (!currency) return null;
  return {
    columns: [UNIT_HEADING[data.series.unit], "Paid out", "Previous period"],
    rows: moneyLineColumns(
      data.series.buckets,
      data.previous.series.buckets,
      data.series.unit,
      currency,
      (bucket) => bucket.paid
    ).map((column) => [column.label, column.display, column.previousDisplay]),
  };
}

const UNIT_HEADING = { hour: "Hour", day: "Day", week: "Week" } as const;

function providerTable(data: PayoutsDashboard): ChartTable {
  return {
    columns: ["Provider", "Paid", "Failed", "Returned", "Unknown", "Success rate"],
    rows: data.providerSuccess.map((row) => [
      row.provider.name,
      whole.format(row.success),
      whole.format(row.failed),
      whole.format(row.returned),
      whole.format(row.unknown),
      row.successRateBps === null ? "None ended" : formatBps(row.successRateBps),
    ]),
  };
}

type Part = { data: PayoutsDashboard; list: (filters?: string) => string };

/**
 * The period's figures in the main currency, each against the previous period, then the payouts
 * whose outcome is unknown, live from payout-service, whatever the period.
 */
/** A money card's value from payout-service's per-currency totals; a dash until it sends them. */
function liveMoney(
  totals: MadeTotal[] | null | undefined,
  pick: (total: MadeTotal) => string | null
) {
  if (!totals) return { value: "—" };
  const [main, ...rest] = totals.filter((total) => pick(total) !== null);
  if (!main) return { value: totals.length ? "—" : "None" };
  return {
    value: formatMoney(pick(main)!, main.currency),
    others: rest.length,
  };
}

/**
 * The cards from payout-service itself, while the portal API's figures are only a sample: what
 * was paid out and charged (its totals, by completion day), the success rate from its own status
 * counts, payouts made, and unknown outcomes. It has no time-to-pay figure, so that card waits.
 */
function liveStatement(live: LivePayouts | null): StatementFigure[] {
  const paid = live?.paid ?? null;
  const madeList = payoutsMadeHref(defaultPayoutQuery());
  const amount = liveMoney(paid?.totals, (total) => total.amount);
  const fees = liveMoney(paid?.totals, (total) => total.merchantCharges);
  const count = (status: string) => live?.byStatus?.find((row) => row.status === status)?.count;
  const success = count("SUCCESS");
  const failed = count("FAILED");
  const ended = success === undefined || failed === undefined ? null : success + failed;
  const others = (n?: number) => (n ? `+${n} ${n === 1 ? "currency" : "currencies"}` : undefined);
  return [
    {
      id: "paid",
      label: "Paid out",
      icon: Send,
      hue: "blue",
      href: madeList,
      value: amount.value,
      note: paid
        ? [
            `${whole.format(paid.count)} ${paid.count === 1 ? "payout" : "payouts"}`,
            others(amount.others),
          ]
            .filter(Boolean)
            .join(" · ")
        : undefined,
    },
    {
      id: "fees",
      label: "Fees charged",
      icon: Receipt,
      hue: "teal",
      href: madeList,
      value: fees.value,
      note: others(fees.others),
    },
    {
      id: "success",
      label: "Success rate",
      icon: CircleCheck,
      hue: "violet",
      value: ended ? formatBps(Math.round(((success ?? 0) * 10000) / ended)) : "—",
      note: ended ? `${whole.format(success ?? 0)} of ${whole.format(ended)} paid` : undefined,
    },
    {
      id: "made",
      label: "Payouts made",
      icon: BadgeCheck,
      hue: "teal",
      href: madeList,
      value: paid ? whole.format(paid.count) : "—",
    },
    unknownFigure(live),
  ];
}

/** Every unknown outcome, whatever the period, from payout-service's worklist. */
function unknownFigure(live: LivePayouts | null): StatementFigure {
  return {
    id: "unknown",
    label: "Outcome unknown",
    icon: CircleHelp,
    hue: "red",
    href: payoutListHref({ ...defaultPayoutQuery(), status: "UNKNOWN" }),
    value: live?.unknown === null || live?.unknown === undefined ? "—" : whole.format(live.unknown),
    note: "Check before any retry",
    warn: Boolean(live?.unknown),
  };
}

function statement(
  data: PayoutsDashboard,
  list: Part["list"],
  live: LivePayouts | null
): StatementFigure[] {
  const main = data.paidOut[0];
  const before = main && data.previous.paidOut.find((row) => row.currency === main.currency);
  const others = Math.max(0, data.paidOut.length - 1);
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
      note: others ? `+${others} ${others === 1 ? "currency" : "currencies"}` : undefined,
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
          ? undefined
          : `${whole.format(rate.success)} of ${whole.format(rate.ended)} paid${
              smallSample(rate.ended) ? ", small sample" : ""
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
      label: "Time to pay",
      icon: Timer,
      hue: "orange",
      value: formatSeconds(time.p50),
      note: time.count ? "Median" : undefined,
      change:
        time.p50 !== null && data.previous.completionSeconds.p50 !== null
          ? countChange(time.p50, data.previous.completionSeconds.p50)
          : null,
      good: "down",
    },
    unknownFigure(live),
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
  const rails = data.payouts.byRail ?? [];
  const total = rails.reduce((sum, row) => sum + row.count, 0);
  return (
    <DonutChart
      empty="No payouts sent to a provider in the period."
      centre={{ value: whole.format(total), label: "sent" }}
      other={(rest) => whole.format(rest.reduce((sum, slice) => sum + slice.size, 0))}
      slices={rails.map((row) => ({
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
        label:
          row.successRateBps === null
            ? row.provider.name
            : `${row.provider.name} · ${formatBps(row.successRateBps)}`,
        a: row.success,
        b: row.failed + row.returned,
        detail: [
          {
            label: "Success rate",
            value: row.successRateBps === null ? "None ended" : formatBps(row.successRateBps),
          },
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
