"use client";
import Link from "next/link";
import { CircleCheck, Hourglass, Inbox, Receipt, Skull, Timer, Wallet } from "lucide-react";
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
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { loadDashboardAction } from "../dashboard-actions";
import { formatBps } from "../fee-plans";
import type { CollectionsDashboard } from "../model";
import { notPostedFor } from "../reference";
import { StatusRing } from "./dashboard-charts";

const whole = new Intl.NumberFormat("en-GB");
const tableHead = "border-b border-psp-divider text-left text-note text-psp-muted";

/**
 * COL-08: the collections dashboard at the top of the Collections home. The period row answers
 * the business questions (how much came in, what we earned, how well pushes convert, how fast
 * customers pay), each against the previous period of equal length; the work row is what needs
 * someone now. Every figure comes from the BFF, and every count opens the list that shows it.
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

  return (
    <section
      aria-label="Collections dashboard"
      aria-busy={loading}
      className="mb-8 flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-center justify-end gap-3">
        {/* The header already names the page; the heading stays for screen readers. */}
        <h2 className="sr-only">Collections dashboard</h2>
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
          <PeriodTiles data={data} days={days} against={against} />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Panel title="Money collected" note={`Per ${data.series.unit}, against the ${against}`}>
              <CollectedLine data={data} against={against} />
            </Panel>
            <Panel title="Push success rate" note={`Per ${data.series.unit}`}>
              <RateLineChart
                columns={rateLineColumns(
                  data.series.buckets,
                  data.series.unit,
                  (bucket) => bucket.pushRateBps
                )}
                label="Push success"
                caption="Paid against failed, timed out and cancelled; gaps where no push ended"
              />
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Panel title="Top merchants" note="By money collected in the period">
              <TopMerchants data={data} days={days} />
            </Panel>
            <Panel title="Money received by paybill" note="Per currency, in the period">
              <ByPaybill data={data} days={days} />
            </Panel>
            <Panel title="Requests by status" note="In the period">
              <StatusRing
                byStatus={data.requests.byStatus}
                total={data.requests.total}
                days={days}
              />
            </Panel>
            <Panel
              title="Push success by paybill"
              note="Paid against failed, timed out and cancelled"
            >
              <PushByPaybill data={data} days={days} />
            </Panel>
            <Panel title="Not yet posted" note="Oldest first, now">
              <Unposted data={data} />
            </Panel>
            <Panel title="Failing webhooks by merchant" note="Now">
              <FailingWebhooks data={data} />
            </Panel>
          </div>

          <Outbox outbox={data.outbox} />
        </div>
      )}
    </section>
  );
}

type Part = { data: CollectionsDashboard; days: string };

/** Performance in the period, each figure against the previous period of equal length. */
function PeriodTiles({ data, days, against }: Part & { against: string }) {
  const main = data.collected[0];
  const before = main && data.previous.collected.find((row) => row.currency === main.currency);
  const others = data.collected.length - 1;
  const { pushRate, timeToPaySeconds: time, autoMatched } = data;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatTile
        href={`/collections/payments?${days}${main ? `&currency=${main.currency}` : ""}`}
        icon={Wallet}
        label="Collected"
        value={main ? formatMoney(main.amount, main.currency) : "Nothing yet"}
        note={
          main
            ? `${whole.format(main.count)} payments${
                autoMatched.rateBps === null
                  ? ""
                  : `, ${formatBps(autoMatched.rateBps)} matched automatically`
              }${others ? `. ${others} more ${others === 1 ? "currency" : "currencies"} below` : ""}`
            : undefined
        }
        change={main ? moneyChange(main.amount, before?.amount ?? "0") : null}
        against={against}
      />
      <StatTile
        icon={Receipt}
        label="Fees charged"
        value={main ? formatMoney(main.feeAmount, main.currency) : "—"}
        note="On money collected in the period"
        change={main ? moneyChange(main.feeAmount, before?.feeAmount ?? "0") : null}
        against={against}
      />
      <StatTile
        href={`/collections/requests?status=SUCCESS&${days}`}
        icon={CircleCheck}
        tone="success"
        label="Push success rate"
        value={pushRate.rateBps === null ? "—" : formatBps(pushRate.rateBps)}
        note={
          pushRate.rateBps === null
            ? "No push ended in the period"
            : `${whole.format(pushRate.success)} of ${whole.format(pushRate.ended)} pushes${
                smallSample(pushRate.ended) ? ", a small sample" : ""
              }`
        }
        change={rateChange(pushRate.rateBps, data.previous.pushRate.rateBps)}
        against={against}
      />
      <StatTile
        icon={Timer}
        label="Time to pay, median"
        value={formatSeconds(time.p50)}
        note={
          time.count
            ? `95% within ${formatSeconds(time.p95)}, ${whole.format(time.count)} paid${
                smallSample(time.count) ? ", small sample" : ""
              }`
            : "No pushes paid in the period"
        }
        change={
          time.p50 !== null && data.previous.timeToPaySeconds.p50 !== null
            ? countChange(time.p50, data.previous.timeToPaySeconds.p50)
            : null
        }
        good="down"
        against={against}
      />
    </div>
  );
}

/** What needs someone now, whatever the period. */
function attentionItems(data: CollectionsDashboard): AttentionItem[] {
  const { suspense, unposted, webhooks } = data;
  return [
    {
      id: "suspense",
      label: "Open suspense cases",
      href: "/collections/suspense?status=OPEN",
      icon: Inbox,
      tone: suspense.pastSla > 0 ? "danger" : "warning",
      value: suspense.open,
      detail: suspense.pastSla
        ? `${suspense.pastSla} past the SLA`
        : suspense.inReview
          ? `${suspense.inReview} in review`
          : undefined,
      waiting: suspense.open > 0,
    },
    {
      id: "unposted",
      label: "Payments not yet posted to the ledger",
      href: "/collections/payments?posted=no",
      icon: Hourglass,
      tone: "warning",
      value: unposted.count,
      waiting: unposted.count > 0,
    },
    {
      id: "webhooks",
      label: "Dead webhooks",
      href: "/collections/webhooks?status=DEAD",
      icon: Skull,
      tone: "danger",
      value: webhooks.dead,
      detail: webhooks.failed ? `${webhooks.failed} more failed and are still retrying` : undefined,
      waiting: webhooks.dead > 0,
    },
  ];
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
        others.size ? `. ${[...others].join(", ")} not charted; see the paybill table` : ""
      }`}
    />
  );
}

function TopMerchants({ data, days }: Part) {
  if (!data.topMerchants.length) return <Empty>No money collected for a merchant yet.</Empty>;
  return (
    <table className="w-full text-body">
      <thead className={tableHead}>
        <tr>
          <th className="px-2 pb-1.5 font-normal">Merchant</th>
          <th className="px-2 pb-1.5 text-right font-normal">Payments</th>
          <th className="px-2 pb-1.5 text-right font-normal">Collected</th>
        </tr>
      </thead>
      <tbody>
        {data.topMerchants.map((row) => (
          <tr key={`${row.merchantId}-${row.currency}`} className="border-t border-psp-divider">
            <td className="px-2 py-2">
              <Link
                href={`/collections/payments?merchant=${row.merchantId}&merchant_name=${encodeURIComponent(
                  row.merchantName
                )}&currency=${row.currency}&${days}`}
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

function ByPaybill({ data, days }: Part) {
  if (!data.received.length) return <Empty>No money received in the period.</Empty>;
  return (
    <table className="w-full text-body">
      <thead className={tableHead}>
        <tr>
          <th className="px-2 pb-1.5 font-normal">Paybill</th>
          <th className="px-2 pb-1.5 font-normal">Provider</th>
          <th className="px-2 pb-1.5 text-right font-normal">Payments</th>
          <th className="px-2 pb-1.5 text-right font-normal">Amount</th>
        </tr>
      </thead>
      <tbody>
        {data.received.map((row) => (
          <tr key={`${row.paybill.id}-${row.currency}`} className="border-t border-psp-divider">
            <td className="px-2 py-2">
              <Link
                href={`/collections/payments?paybill=${row.paybill.id}&${days}`}
                className="font-mono text-primary hover:underline"
              >
                {row.paybill.shortcode}
              </Link>
            </td>
            <td className="px-2 py-2 text-psp-body">{row.providerName}</td>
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

function PushByPaybill({ data, days }: Part) {
  if (!data.pushSuccess.length) return <Empty>No pushes in the period.</Empty>;
  return (
    <ul className="flex flex-col gap-3">
      {data.pushSuccess.map((row) => (
        <li key={row.paybill.id}>
          <Link
            href={`/collections/requests?paybill=${row.paybill.id}&${days}`}
            className="flex flex-col gap-1.5 rounded-lg px-2 py-1.5 hover:bg-psp-surface"
          >
            <span className="flex items-baseline justify-between gap-3 text-body">
              <span className="font-semibold">
                {row.providerName}{" "}
                <span className="font-mono font-normal text-psp-body">
                  · {row.paybill.shortcode}
                </span>
              </span>
              <span className="font-semibold tabular-nums">
                {row.successRateBps === null ? "No pushes" : formatBps(row.successRateBps)}
              </span>
            </span>
            {/* A meter: one hue on a same-ramp track; the figure beside it carries the value. */}
            <span
              aria-hidden="true"
              className="block h-2 overflow-hidden rounded-full bg-psp-brand-soft"
            >
              <span
                className="block h-full rounded-full bg-psp-brand"
                style={{ width: `${(row.successRateBps ?? 0) / 100}%` }}
              />
            </span>
            <span className="text-note text-psp-body">
              {row.success} paid · {row.failed} failed · {row.timedOut} timed out ·{" "}
              {row.cancelledByUser} cancelled by the customer
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Unposted({ data }: { data: CollectionsDashboard }) {
  if (!data.unposted.oldest.length) return <Empty>Every received payment is posted.</Empty>;
  const now = new Date();
  return (
    <ul className="flex flex-col">
      {data.unposted.oldest.map((row) => (
        <li key={row.publicId}>
          <Link
            href={`/collections/payments/${encodeURIComponent(row.publicId)}`}
            className={rowLink}
          >
            <span className="font-mono text-note">{row.receipt}</span>
            <span className="flex items-center gap-3 text-body">
              <Money amount={row.amount} currency={row.currency} />
              <span className="font-semibold text-psp-warning">
                {notPostedFor({ ledgerEntryId: null, receivedAt: row.receivedAt }, now)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function FailingWebhooks({ data }: { data: CollectionsDashboard }) {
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
            `/collections/webhooks?status=${status}&merchant=${row.merchantId}&merchant_name=${encodeURIComponent(row.merchantName)}`;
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

/** The spec's outbox figures (COL-08), kept to one quiet line: the service retries these. */
function Outbox({ outbox }: { outbox: Record<string, number> }) {
  const pending = outbox.PENDING ?? 0;
  const failed = outbox.FAILED ?? 0;
  return (
    <p className="flex flex-wrap items-center gap-x-2 rounded-xl border border-psp-line bg-psp-surface px-4 py-2.5 text-note text-psp-body">
      <span className="font-semibold text-psp-ink">Collection outbox</span>
      <span>
        {pending} pending ·{" "}
        <span className={cn(failed > 0 && "text-psp-danger")}>{failed} failed</span>
      </span>
      <span className="text-psp-muted">
        Events still to publish, now. The collection service retries them; there is no list of them
        in the portal.
      </span>
    </p>
  );
}
