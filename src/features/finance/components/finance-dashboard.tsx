"use client";
import {
  ArrowRightLeft,
  Coins,
  HandCoins,
  Receipt,
  Scale,
  TimerOff,
  UserCheck,
} from "lucide-react";
import {
  DashboardError,
  Empty,
  PeriodControls,
  previousPeriodLabel,
  useDashboardPeriod,
  type DashboardPeriod,
} from "@/components/dashboard/dashboard-parts";
import { type AttentionItem } from "@/components/dashboard/attention";
import { AttentionList } from "@/components/dashboard/attention-list";
import { Panel } from "@/components/ui/panel";
import { StatTile } from "@/components/ui/stat-tile";
import { MoneyLineChart } from "@/components/dashboard/trend-charts";
import { moneyChange, moneyLineColumns } from "@/lib/dashboard-series";
import { formatUpdated } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  inTransitTile,
  netRevenueChange,
  revenueHref,
  revenueTiles,
  type FinanceDashboard,
} from "../dashboard";
import { loadFinanceDashboardAction } from "../dashboard-actions";
import { CHECK_NAMES, type ReconciliationCheck } from "../reconciliation";

const ago = (at: string) => formatUpdated(at).toLowerCase();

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

  return (
    <section
      aria-label="Finance dashboard"
      aria-busy={loading}
      className="mb-8 flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-center justify-end gap-3">
        {/* The header already names the page; the heading stays for screen readers. */}
        <h2 className="sr-only">Finance dashboard</h2>
        <PeriodControls
          today={today}
          preset={preset}
          setPreset={setPreset}
          period={period}
          setPeriod={setPeriod}
          loading={loading}
        />
      </div>

      {error && <DashboardError message={error} />}

      {data && (
        <div className={cn("flex flex-col gap-5 transition-opacity", loading && "opacity-60")}>
          <AttentionList items={attentionItems(data)} />
          <RevenueTiles data={data} period={period} against={against} />
          <Panel title="Net revenue" note={`Per ${data.series.unit}, against the ${against}`}>
            <NetRevenueLine data={data} against={against} />
          </Panel>
        </div>
      )}
    </section>
  );
}

/** The period's revenue in its main currency, each figure against the previous period. */
function RevenueTiles({
  data,
  period,
  against,
}: {
  data: FinanceDashboard;
  period: DashboardPeriod;
  against: string;
}) {
  const { main, before, others } = revenueTiles(data);
  const href = revenueHref(period);
  const differs = data.revenue.filter((row) => !row.matchesLedger).map((row) => row.currency);
  const netNote = [
    differs.length
      ? `Differs from the ledger in ${differs.join(", ")}`
      : "Fees less provider charges",
    others.length ? `${others.join(", ")} in revenue and costs` : "",
  ]
    .filter(Boolean)
    .join(". ");
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <StatTile
        href={href}
        icon={Coins}
        tone="success"
        label="Net revenue"
        value={main ? formatMoney(main.netRevenue, main.currency) : "Nothing yet"}
        note={netNote}
        warn={differs.length > 0}
        change={main ? netRevenueChange(main.netRevenue, before?.netRevenue) : null}
        against={against}
      />
      <StatTile
        href={href}
        icon={Receipt}
        label="Fees earned"
        value={main ? formatMoney(main.fees, main.currency) : "—"}
        note={
          main
            ? `${formatMoney(main.collectionFees, main.currency)} from collections, ${formatMoney(main.payoutFees, main.currency)} from payouts`
            : "No fees in the period"
        }
        change={main ? moneyChange(main.fees, before?.fees ?? "0") : null}
        against={against}
      />
      <StatTile
        href={href}
        icon={HandCoins}
        label="Provider charges"
        value={main ? formatMoney(main.providerCharges, main.currency) : "—"}
        note="Charged on successful payouts"
        change={main ? moneyChange(main.providerCharges, before?.providerCharges ?? "0") : null}
        good="down"
        against={against}
      />
    </div>
  );
}

/** What waits for finance now, whatever the period: rows for what needs someone. */
function attentionItems(data: FinanceDashboard): AttentionItem[] {
  const { reconciliation, adjustments, expiredHolds } = data;
  const failing = reconciliation.checks
    .filter((item) => item.breaks > 0)
    .map(
      (item) =>
        `${CHECK_NAMES[item.check as ReconciliationCheck]?.name ?? item.check} ${item.breaks}`
    );
  const { row, others } = inTransitTile(data.inTransit);
  const alsoLeft = others.filter((item) => item.leftOver !== "0").map((item) => item.currency);
  const leftOver = !!row && row.leftOver !== "0";
  return [
    {
      id: "breaks",
      label: "Reconciliation breaks",
      href: "/finance/reconciliation",
      icon: Scale,
      tone: "danger",
      value: reconciliation.breaks,
      detail: `${failing.join(", ")} over the last 7 days`,
      waiting: reconciliation.breaks > 0,
    },
    {
      id: "adjustments",
      label: "Adjustments to approve",
      href: "/finance/adjustments",
      icon: UserCheck,
      tone: "warning",
      value: adjustments.waiting,
      detail: adjustments.oldestPreparedAt
        ? `The oldest was prepared ${ago(adjustments.oldestPreparedAt)}`
        : undefined,
      waiting: adjustments.waiting > 0,
    },
    {
      id: "holds",
      label: "Holds past expiry",
      href: "/finance/holds?expired=true",
      icon: TimerOff,
      tone: "warning",
      value: expiredHolds.count,
      detail: `${expiredHolds.held.map((item) => formatMoney(item.amount, item.currency)).join(" and ")} held${
        expiredHolds.oldestExpiredAt
          ? `; the oldest expired ${ago(expiredHolds.oldestExpiredAt)}`
          : ""
      }`,
      waiting: expiredHolds.count > 0,
    },
    {
      id: "transit",
      label: "Float in transit",
      href: "/finance/float",
      icon: ArrowRightLeft,
      tone: "warning",
      value: row ? formatMoney(row.leftOver, row.currency) : "—",
      detail: leftOver
        ? `Left over with no sweep to explain it${row.leftOverSince ? `, since ${ago(row.leftOverSince)}` : ""}${
            alsoLeft.length ? `. Also in ${alsoLeft.join(", ")}` : ""
          }`
        : undefined,
      waiting: leftOver,
    },
  ];
}

function NetRevenueLine({ data, against }: { data: FinanceDashboard; against: string }) {
  const { main, others } = revenueTiles(data);
  if (!main) return <Empty>Nothing earned or charged in the period.</Empty>;
  const currency = main.currency;
  return (
    <MoneyLineChart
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
