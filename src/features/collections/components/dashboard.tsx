"use client";
import Link from "next/link";
import { Hourglass, Inbox, Send, Skull } from "lucide-react";
import {
  DashboardError,
  Empty,
  FigureTile,
  Panel,
  PeriodControls,
  rowLink,
  useDashboardPeriod,
  type DashboardPeriod,
} from "@/components/dashboard/dashboard-parts";
import {
  MoneySplit,
  MoneyTrend,
  RequestTrend,
  StatusRing,
  providerRows,
  sourceRows,
} from "./dashboard-charts";
import { Money } from "@/components/ui/money";
import { cn } from "@/lib/utils";
import { loadDashboardAction } from "../dashboard-actions";
import { formatBps } from "../fee-plans";
import type { CollectionsDashboard } from "../model";
import { notPostedFor } from "../reference";

/**
 * COL-08: the collections dashboard at the top of the Collections home. Period figures (requests,
 * push success, money received) follow the chosen EAT days; suspense, unposted payments, failing
 * webhooks and the outbox are the state now. Every figure comes from the BFF and opens its list.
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
  const now = new Date();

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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <FigureTile
              href={`/collections/requests?${days}`}
              icon={Send}
              label="Payment requests"
              value={data.requests.total}
            />
            <FigureTile
              href="/collections/suspense?status=OPEN"
              icon={Inbox}
              label="Open suspense cases"
              tone="warning"
              value={data.suspense.open}
              note={
                data.suspense.pastSla
                  ? `${data.suspense.pastSla} past the SLA`
                  : `${data.suspense.inReview} in review`
              }
              warn={data.suspense.pastSla > 0}
            />
            <FigureTile
              href="/collections/payments?posted=no"
              icon={Hourglass}
              label="Not yet posted"
              tone="warning"
              value={data.unposted.count}
            />
            <FigureTile
              href="/collections/webhooks?status=DEAD"
              icon={Skull}
              label="Dead webhooks"
              tone="danger"
              value={data.webhooks.dead}
              note={`${data.webhooks.failed} failed, still retrying`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Panel title="Money received" note={`Per ${data.series.unit}, in the period`}>
              <MoneyTrend series={data.series} />
            </Panel>
            <Panel title="Payment requests" note={`Per ${data.series.unit}, by outcome now`}>
              <RequestTrend series={data.series} />
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Panel title="Received by source" note="STK push or paybill, in the period">
              <MoneySplit
                rows={sourceRows(data.receivedBySource)}
                empty="No money received in the period."
              />
            </Panel>
            <Panel title="Received by provider" note="In the period">
              <MoneySplit
                rows={providerRows(data.receivedByProvider)}
                empty="No money received in the period."
              />
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Panel title="Requests by status" note="In the period">
              <StatusRing
                byStatus={data.requests.byStatus}
                total={data.requests.total}
                days={days}
              />
            </Panel>

            <Panel title="Push success" note="Success against failed, timed out and cancelled">
              {data.pushSuccess.length ? (
                <ul className="flex flex-col gap-3">
                  {data.pushSuccess.map((row) => (
                    <li key={row.paybill.id}>
                      <Link
                        href={`/collections/requests?paybill=${row.paybill.id}&${days}`}
                        className="flex flex-col gap-1.5 rounded-lg px-2 py-1.5 hover:bg-psp-surface"
                      >
                        <span className="flex items-baseline justify-between gap-3 text-[14px]">
                          <span className="font-semibold">
                            {row.providerName}{" "}
                            <span className="font-mono font-normal text-psp-body">
                              · {row.paybill.shortcode}
                            </span>
                          </span>
                          <span className="font-semibold tabular-nums">
                            {row.successRateBps === null
                              ? "No pushes"
                              : formatBps(row.successRateBps)}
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
                        <span className="text-[12.5px] text-psp-body">
                          {row.success} succeeded · {row.failed} failed · {row.timedOut} timed out ·{" "}
                          {row.cancelledByUser} cancelled
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No pushes in the period.</Empty>
              )}
            </Panel>

            <Panel title="Money received by paybill" note="Per currency, in the period">
              {data.received.length ? (
                <table className="w-full text-[14px]">
                  <thead className="border-b border-psp-divider text-left text-[12.5px] text-psp-muted">
                    <tr>
                      <th className="px-2 pb-1.5 font-normal">Paybill</th>
                      <th className="px-2 pb-1.5 text-right font-normal">Payments</th>
                      <th className="px-2 pb-1.5 text-right font-normal">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.received.map((row) => (
                      <tr
                        key={`${row.paybill.id}-${row.currency}`}
                        className="border-t border-psp-divider"
                      >
                        <td className="px-2 py-2">
                          <Link
                            href={`/collections/payments?paybill=${row.paybill.id}&${days}`}
                            className="font-mono text-primary hover:underline"
                          >
                            {row.paybill.shortcode}
                          </Link>
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{row.count}</td>
                        <td className="px-2 py-2 text-right font-semibold">
                          <Money amount={row.amount} currency={row.currency} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <Empty>No money received in the period.</Empty>
              )}
            </Panel>

            <Panel title="Not yet posted" note="Oldest first, now">
              {data.unposted.oldest.length ? (
                <ul className="flex flex-col">
                  {data.unposted.oldest.map((row) => (
                    <li key={row.publicId}>
                      <Link
                        href={`/collections/payments/${encodeURIComponent(row.publicId)}`}
                        className={rowLink}
                      >
                        <span className="font-mono text-[13px]">{row.receipt}</span>
                        <span className="flex items-center gap-3 text-[13.5px]">
                          <Money amount={row.amount} currency={row.currency} />
                          <span className="font-semibold text-psp-warning">
                            {notPostedFor({ ledgerEntryId: null, receivedAt: row.receivedAt }, now)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>Every received payment is posted.</Empty>
              )}
            </Panel>

            <Panel title="Failing webhooks by merchant" note="Now">
              {data.webhooks.byMerchant.length ? (
                <table className="w-full text-[14px]">
                  <thead className="border-b border-psp-divider text-left text-[12.5px] text-psp-muted">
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
              ) : (
                <Empty>No failed or dead webhooks.</Empty>
              )}
            </Panel>

            <Panel title="Collection outbox" note="Events still to publish, now">
              <dl className="grid grid-cols-2 gap-3">
                {(["PENDING", "FAILED"] as const).map((status) => (
                  <div key={status} className="rounded-xl bg-psp-surface px-4 py-3">
                    <dt className="text-[12.5px] text-psp-body">
                      {status === "PENDING" ? "Pending" : "Failed"}
                    </dt>
                    <dd className="font-heading text-[22px] font-bold tabular-nums">
                      {data.outbox[status] ?? 0}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="text-[12.5px] text-psp-muted">
                The collection service retries these; the portal has no list of them.
              </p>
            </Panel>
          </div>
        </div>
      )}
    </section>
  );
}
