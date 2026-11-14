"use client";
import Link from "next/link";
import {
  CircleCheck,
  Landmark,
  Receipt,
  ShieldAlert,
  Skull,
  Timer,
  UserCheck,
  Wallet,
} from "lucide-react";
import {
  DashboardError,
  Empty,
  PeriodControls,
  previousPeriodLabel,
  rowLink,
  useDashboardPeriod,
  type DashboardPeriod,
} from "@/components/dashboard/dashboard-parts";
import { Panel } from "@/components/ui/panel";
import { type AttentionItem } from "@/components/dashboard/attention";
import { AttentionList } from "@/components/dashboard/attention-list";
import { StatTile } from "@/components/ui/stat-tile";
import { MoneyLineChart, RateLineChart } from "@/components/dashboard/trend-charts";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  countChange,
  formatSeconds,
  moneyChange,
  moneyLineColumns,
  rateChange,
  rateLineColumns,
  smallSample,
  topCurrency,
} from "@/lib/dashboard-series";
import { formatUpdated } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { formatBps } from "@/features/collections/fee-plans";
import { loadPayoutDashboardAction } from "../dashboard-actions";
import { PAYOUT_LOOKS, RAIL_LABELS, labelOf, type PayoutsDashboard } from "../model";

const ATTENTION_REASONS = [
  { reason: "UNKNOWN", label: "Outcome unknown", hint: "Ask the provider for the status" },
  { reason: "STUCK", label: "Stuck with the provider", hint: "Past the provider's wait limit" },
  { reason: "RETRYABLE", label: "Failed, can retry", hint: "The provider's failure wasn't final" },
] as const;

const QUEUES = [
  { queue: "STAFF", label: "Staff approvals" },
  { queue: "MERCHANT", label: "Merchants' own approvals (read-only)" },
] as const;

const whole = new Intl.NumberFormat("en-GB");
const share = (count: number, total: number) =>
  total ? `${Math.round((count * 100) / total)}%` : "";

/** A thin brand meter: the figure beside it carries the value. */
const Meter = ({ percent }: { percent: number }) => (
  <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-psp-brand-soft">
    <span className="block h-full rounded-full bg-psp-brand" style={{ width: `${percent}%` }} />
  </span>
);

const tableHead = "border-b border-psp-divider text-left text-note text-psp-muted";

/**
 * PAY-11: the payouts dashboard at the top of the Payouts home. Period figures (payouts by
 * status and rail, provider success, money paid, completion time, the trends) count payouts
 * created in the chosen EAT days; approvals, attention, screening, float and webhooks are the
 * state now. Every figure comes from the BFF, and every count opens the list that shows it.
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

  return (
    <section
      aria-label="Payouts dashboard"
      aria-busy={loading}
      className="mb-8 flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-center justify-end gap-3">
        {/* The header already names the page; the heading stays for screen readers. */}
        <h2 className="sr-only">Payouts dashboard</h2>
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
          <PeriodTiles data={data} list={list} against={against} />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Panel title="Money paid out" note={`Per ${data.series.unit}, against the ${against}`}>
              <PaidLine data={data} against={against} />
            </Panel>
            <Panel title="Success rate" note={`Per ${data.series.unit}`}>
              <RateLineChart
                columns={rateLineColumns(
                  data.series.buckets,
                  data.series.unit,
                  (bucket) => bucket.successRateBps
                )}
                label="Success"
                caption="Paid against failed and returned; gaps where no payout ended"
              />
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Panel title="Payouts by status" note="Created in the period, status now">
              <ByStatus data={data} list={list} />
            </Panel>
            <Panel title="Success by provider" note="Paid against failed and returned">
              <ByProvider data={data} list={list} />
            </Panel>
            <Panel title="Payouts by rail" note="Rail of the latest attempt">
              <ByRail data={data} list={list} />
            </Panel>
            <Panel title="Top merchants" note="By money paid out in the period">
              <TopMerchants data={data} list={list} />
            </Panel>
            <Panel title="Needing attention" note="Now">
              <Attention data={data} />
            </Panel>
            <Panel title="Approval queues" note="Waiting now, oldest first">
              <Approvals data={data} />
            </Panel>
            <Panel title="Top failure codes" note="Failed and returned, in the period">
              <FailureCodes data={data} list={list} />
            </Panel>
            <Panel title="Failing webhooks by merchant" note="Now">
              <FailingWebhooks data={data} />
            </Panel>
          </div>

          {data.paidOut.length > 1 && (
            <Panel title="Paid out by currency" note="In the period">
              <PaidByCurrency data={data} list={list} />
            </Panel>
          )}
        </div>
      )}
    </section>
  );
}

type Part = { data: PayoutsDashboard; list: (filters?: string) => string };

/** Performance in the period, each figure against the previous period of equal length. */
function PeriodTiles({ data, list, against }: Part & { against: string }) {
  const main = data.paidOut[0];
  const before = main && data.previous.paidOut.find((row) => row.currency === main.currency);
  const others = data.paidOut.length - 1;
  const { completionSeconds: time, successRate: rate } = data;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatTile
        href={main ? list(`status=SUCCESS&currency=${main.currency}`) : list("status=SUCCESS")}
        icon={Wallet}
        label="Paid out"
        value={main ? formatMoney(main.amount, main.currency) : "Nothing yet"}
        note={`${whole.format(main?.count ?? 0)} paid of ${whole.format(data.payouts.total)} created${
          others ? `. ${others} more ${others === 1 ? "currency" : "currencies"} below` : ""
        }`}
        change={main ? moneyChange(main.amount, before?.amount ?? "0") : null}
        against={against}
      />
      <StatTile
        icon={Receipt}
        label="Fees charged"
        value={main ? formatMoney(main.feeAmount, main.currency) : "—"}
        note="On payouts paid in the period"
        change={main ? moneyChange(main.feeAmount, before?.feeAmount ?? "0") : null}
        against={against}
      />
      <StatTile
        href={list("status=SUCCESS")}
        icon={CircleCheck}
        tone="success"
        label="Success rate"
        value={rate.rateBps === null ? "—" : formatBps(rate.rateBps)}
        note={
          rate.rateBps === null
            ? "No payouts ended yet"
            : `${whole.format(rate.success)} of ${whole.format(rate.ended)} ended${
                smallSample(rate.ended) ? ", a small sample" : ""
              }`
        }
        change={rateChange(rate.rateBps, data.previous.successRate.rateBps)}
        against={against}
      />
      <StatTile
        icon={Timer}
        label="Time to pay, median"
        value={formatSeconds(time.p50)}
        note={
          time.count
            ? `95% within ${formatSeconds(time.p95)}, ${time.count} paid${
                smallSample(time.count) ? ", small sample" : ""
              }`
            : "No paid payouts in the period"
        }
        change={
          time.p50 !== null && data.previous.completionSeconds.p50 !== null
            ? countChange(time.p50, data.previous.completionSeconds.p50)
            : null
        }
        good="down"
        against={against}
      />
    </div>
  );
}

/** What needs someone now, whatever the period. */
function attentionItems(data: PayoutsDashboard): AttentionItem[] {
  const staff = data.approvals.STAFF;
  const { screening, float, webhooks } = data;
  return [
    {
      id: "approvals",
      label: "Payouts waiting for staff approval",
      href: "/payouts/approvals?queue=STAFF",
      icon: UserCheck,
      tone: "warning",
      value: staff.count,
      detail: staff.oldestWaitingSince
        ? `The oldest has waited since ${formatUpdated(staff.oldestWaitingSince).toLowerCase()}`
        : undefined,
      waiting: staff.count > 0,
    },
    {
      id: "screening",
      label: "Open screening results",
      href: "/payouts/screening?state=OPEN",
      icon: ShieldAlert,
      tone: screening.hit > 0 ? "danger" : "warning",
      value: screening.open,
      detail: `${screening.hit} ${screening.hit === 1 ? "hit" : "hits"} and ${screening.review} to review`,
      waiting: screening.open > 0,
    },
    {
      id: "float",
      label: "Floats below threshold",
      href: "/payouts/float",
      icon: Landmark,
      tone: "warning",
      value: float.belowThreshold,
      detail: `Of ${float.accounts} funding accounts${float.stale ? `; ${float.stale} with an old balance` : ""}`,
      waiting: float.belowThreshold > 0,
    },
    {
      id: "webhooks",
      label: "Dead webhooks",
      href: "/payouts/webhooks?status=DEAD",
      icon: Skull,
      tone: "danger",
      value: webhooks.dead,
      detail: webhooks.failed ? `${webhooks.failed} more failed and are still retrying` : undefined,
      waiting: webhooks.dead > 0,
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
        others.size ? `. ${[...others].join(", ")} not charted; see paid out by currency` : ""
      }`}
    />
  );
}

function ByStatus({ data, list }: Part) {
  const rows = Object.entries(data.payouts.byStatus)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  if (!rows.length) return <Empty>No payouts in the period.</Empty>;
  return (
    <ul className="flex flex-col">
      {rows.map(([status, count]) => {
        const look = statusLook(PAYOUT_LOOKS, status);
        return (
          <li key={status}>
            <Link href={list(`status=${status}`)} className={rowLink}>
              <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
              <span className="font-semibold tabular-nums">
                {whole.format(count)}
                <span className="ml-2 text-note font-normal text-psp-muted">
                  {share(count, data.payouts.total)}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ByProvider({ data, list }: Part) {
  if (!data.providerSuccess.length)
    return <Empty>No payouts sent to a provider in the period.</Empty>;
  return (
    <ul className="flex flex-col gap-3">
      {data.providerSuccess.map((row) => {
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
        return (
          <li key={row.provider.id} className="flex flex-col gap-1.5 px-2 py-1.5">
            <span className="flex items-baseline justify-between gap-3 text-body">
              <Link href={list(provider)} className="font-semibold hover:underline">
                {row.provider.name}
              </Link>
              <span className="font-semibold tabular-nums">
                {row.successRateBps === null ? "None ended" : formatBps(row.successRateBps)}
                {ended > 0 && smallSample(ended) && (
                  <span className="ml-2 text-caption font-normal text-psp-muted">small sample</span>
                )}
              </span>
            </span>
            <Meter percent={(row.successRateBps ?? 0) / 100} />
            <span className="flex flex-wrap gap-x-1.5 text-note text-psp-body">
              {count("SUCCESS", row.success, "paid")} ·{count("FAILED", row.failed, "failed")} ·
              {count("RETURNED", row.returned, "returned")} ·
              {count("UNKNOWN", row.unknown, "unknown")}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function ByRail({ data, list }: Part) {
  if (!data.payouts.byRail.length)
    return <Empty>No payouts sent to a provider in the period.</Empty>;
  const top = Math.max(...data.payouts.byRail.map((row) => row.count));
  return (
    <ul className="flex flex-col">
      {data.payouts.byRail.map((row) => (
        <li key={row.rail}>
          <Link
            href={list(`rail=${row.rail}`)}
            className={cn(rowLink, "flex-col items-stretch gap-1.5")}
          >
            <span className="flex items-baseline justify-between gap-3 text-body">
              <span className="text-psp-ink-soft">{labelOf(RAIL_LABELS, row.rail)}</span>
              <span className="font-semibold tabular-nums">{whole.format(row.count)}</span>
            </span>
            <Meter percent={(row.count * 100) / top} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TopMerchants({ data, list }: Part) {
  if (!data.topMerchants.length) return <Empty>Nothing paid out in the period.</Empty>;
  return (
    <table className="w-full text-body">
      <thead className={tableHead}>
        <tr>
          <th className="px-2 pb-1.5 font-normal">Merchant</th>
          <th className="px-2 pb-1.5 text-right font-normal">Payouts</th>
          <th className="px-2 pb-1.5 text-right font-normal">Paid out</th>
        </tr>
      </thead>
      <tbody>
        {data.topMerchants.map((row) => (
          <tr key={`${row.merchantId}-${row.currency}`} className="border-t border-psp-divider">
            <td className="px-2 py-2">
              <Link
                href={list(`status=SUCCESS&merchant=${row.merchantId}&currency=${row.currency}`)}
                className="font-semibold text-primary hover:underline"
              >
                {row.merchantName}
              </Link>
            </td>
            <td className="px-2 py-2 text-right tabular-nums">{whole.format(row.count)}</td>
            <td className="px-2 py-2 text-right font-semibold">
              <Money amount={row.amount} currency={row.currency} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Attention({ data }: { data: PayoutsDashboard }) {
  return (
    <ul className="flex flex-col">
      {ATTENTION_REASONS.map(({ reason, label, hint }) => (
        <li key={reason}>
          <Link href={`/payouts/attention?reason=${reason}`} className={rowLink}>
            <span className="flex flex-col">
              <span className="text-body text-psp-ink-soft">{label}</span>
              <span className="text-note text-psp-muted">{hint}</span>
            </span>
            <span
              className={cn(
                "figures text-heading font-bold",
                data.attention[reason] > 0 ? "text-psp-warning" : "text-psp-ink"
              )}
            >
              {data.attention[reason]}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Approvals({ data }: { data: PayoutsDashboard }) {
  return (
    <ul className="flex flex-col">
      {QUEUES.map(({ queue, label }) => {
        const row = data.approvals[queue];
        return (
          <li key={queue}>
            <Link href={`/payouts/approvals?queue=${queue}`} className={rowLink}>
              <span className="flex flex-col">
                <span className="text-body text-psp-ink-soft">{label}</span>
                <span className="text-note text-psp-muted">
                  {row.oldestWaitingSince
                    ? `Oldest waiting since ${formatUpdated(row.oldestWaitingSince).toLowerCase()}`
                    : "Nothing waiting"}
                </span>
              </span>
              <span className="figures text-heading font-bold">{row.count}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function FailureCodes({ data, list }: Part) {
  if (!data.failureCodes.length) return <Empty>No failed or returned payouts in the period.</Empty>;
  return (
    <ul className="flex flex-col">
      {data.failureCodes.map((row) => (
        <li key={row.failureCode}>
          <Link href={list(`failure=${row.failureCode}`)} className={rowLink}>
            <span className="font-mono text-note">{row.failureCode}</span>
            <span className="font-semibold tabular-nums">{whole.format(row.count)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function FailingWebhooks({ data }: { data: PayoutsDashboard }) {
  if (!data.webhooks.byMerchant.length) return <Empty>No failed or dead webhooks.</Empty>;
  return (
    <table className="w-full text-body">
      <thead className={tableHead}>
        <tr>
          <th className="px-2 pb-1.5 font-normal">Merchant</th>
          <th className="px-2 pb-1.5 text-right font-normal">Failed</th>
          <th className="px-2 pb-1.5 text-right font-normal">Dead</th>
        </tr>
      </thead>
      <tbody>
        {data.webhooks.byMerchant.map((row) => {
          const link = (status: string) =>
            `/payouts/webhooks?status=${status}&merchant=${row.merchantId}`;
          return (
            <tr key={row.merchantId} className="border-t border-psp-divider">
              <td className="px-2 py-2 font-semibold">{row.merchantName}</td>
              <td className="px-2 py-2 text-right tabular-nums">
                <Link href={link("FAILED")} className="text-primary hover:underline">
                  {row.failed}
                </Link>
              </td>
              <td className="px-2 py-2 text-right tabular-nums">
                <Link href={link("DEAD")} className="text-primary hover:underline">
                  {row.dead}
                </Link>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function PaidByCurrency({ data, list }: Part) {
  return (
    <table className="w-full text-body">
      <thead className={tableHead}>
        <tr>
          <th className="px-2 pb-1.5 font-normal">Currency</th>
          <th className="px-2 pb-1.5 text-right font-normal">Payouts</th>
          <th className="px-2 pb-1.5 text-right font-normal">Paid</th>
          <th className="px-2 pb-1.5 text-right font-normal">Fees</th>
        </tr>
      </thead>
      <tbody>
        {data.paidOut.map((row) => (
          <tr key={row.currency} className="border-t border-psp-divider">
            <td className="px-2 py-2">
              <Link
                href={list(`status=SUCCESS&currency=${row.currency}`)}
                className="font-mono text-primary hover:underline"
              >
                {row.currency}
              </Link>
            </td>
            <td className="px-2 py-2 text-right tabular-nums">{whole.format(row.count)}</td>
            <td className="px-2 py-2 text-right font-semibold">
              <Money amount={row.amount} currency={row.currency} />
            </td>
            <td className="px-2 py-2 text-right">
              <Money amount={row.feeAmount} currency={row.currency} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
