"use client";
import { useRef, useState, useTransition } from "react";
import { Banknote, CircleX, HandCoins, ListChecks, Percent } from "lucide-react";
import { BreakdownList } from "@/components/dashboard/breakdown-list";
import { ChartCard } from "@/components/dashboard/chart-card";
import { ColumnChart } from "@/components/dashboard/column-chart";
import { Empty, PeriodBar, RefreshButton } from "@/components/dashboard/dashboard-parts";
import { DonutChart } from "@/components/dashboard/donut-chart";
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import { RateLineChart } from "@/components/dashboard/rate-line-chart";
import { statusHues } from "@/components/dashboard/series";
import { StackedCountChart } from "@/components/dashboard/stacked-count-chart";
import { MoneyAreaChart } from "@/components/dashboard/trend-charts";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { countChange } from "@/lib/dashboard-series";
import { formatDateTime } from "@/lib/time";
import { statusLook } from "@/lib/status";
import { loadOverviewAction } from "../actions";
import {
  formatAmount,
  formatCount,
  formatRate,
  OUTCOME_LABELS,
  PAYMENT_MODE_LABELS,
  STATUS_LOOKS,
  type LookupSource,
  type LookupSummary,
} from "../model";
import {
  amountChange,
  OVERVIEW_PRESETS,
  againstName,
  customRangeProblem,
  MAX_OVERVIEW_DAYS,
  periodName,
  utcToday,
  successBps,
  successChange,
  type Overview,
  type OverviewActivity,
  type OverviewPreset,
  type OverviewSelection,
} from "../overview-model";
import { ServiceErrorNotice } from "./parts";

const LABELS = OUTCOME_LABELS.requests;

/** "From the newest 1,000 of 3,210 receipts", when the rows read are only part of the period. */
function coverageNote([read, total]: [number, number], what: string): string | null {
  return read < total
    ? `From the newest ${formatCount(read)} of ${formatCount(total)} ${what}`
    : null;
}

function statusSlices(source: LookupSource, summary: LookupSummary) {
  const rows = summary.byStatus.filter((item) => item.count > 0);
  const looks = rows.map((item) => statusLook(STATUS_LOOKS[source], item.status));
  const hues = statusHues(looks.map((look) => look.tone));
  return rows.map((item, index) => ({
    key: item.status,
    label: looks[index].label,
    name: looks[index].label,
    size: item.count,
    display: formatCount(item.count),
    hue: hues[index],
  }));
}

function figures(data: Overview): StatementFigure[] {
  const against = data.requests.ok ? data.requests.data : null;
  const activity: OverviewActivity | null = data.activity.ok ? data.activity.data : null;
  const buckets = activity?.buckets ?? [];
  const partialReceipts = activity && coverageNote(activity.coverage.receipts, "receipts");
  const now = against?.now;
  const rate = now ? successBps(now) : null;
  return [
    {
      id: "received",
      icon: Banknote,
      hue: "blue",
      label: "Money received",
      href: "/collections/payments",
      value: activity ? formatAmount(activity.received) : "—",
      change: activity ? amountChange(activity.received, activity.previousReceived) : null,
      note: partialReceipts ?? "All C2B receipts, as the service sends them",
      warn: Boolean(partialReceipts),
      trend: {
        now: buckets.map((bucket) => bucket.receivedSize),
        before: buckets.map((bucket) => bucket.previousReceivedSize),
      },
    },
    {
      id: "requests",
      icon: ListChecks,
      hue: "amber",
      label: "Payment requests",
      href: "/collections/requests",
      value: now ? formatCount(now.total) : "—",
      change: against ? countChange(against.now.total, against.before.total) : null,
      note: now
        ? `${formatCount(now.counts.open)} ${LABELS.open.toLowerCase()}`
        : "Exact count from the service",
      trend: {
        now: buckets.map((bucket) => bucket.success + bucket.failed + bucket.open + bucket.other),
      },
    },
    {
      id: "rate",
      icon: Percent,
      hue: "violet",
      label: "Success rate",
      value: formatRate(rate),
      change: against ? successChange(against.now, against.before) : null,
      note: now
        ? `${formatCount(now.counts.success)} paid of ${formatCount(now.ended)} that ended`
        : undefined,
      trend: {
        now: buckets.map((bucket) => (bucket.rateBps === null ? null : bucket.rateBps / 100)),
      },
    },
    {
      id: "failed",
      icon: CircleX,
      hue: "red",
      label: "Failed requests",
      value: now ? formatCount(now.counts.failed) : "—",
      change: against ? countChange(against.now.counts.failed, against.before.counts.failed) : null,
      good: "down",
      note: "Failed, expired or cancelled",
      warn: Boolean(now?.counts.failed),
      trend: { now: buckets.map((bucket) => bucket.failed) },
    },
    {
      id: "fees",
      icon: HandCoins,
      hue: "teal",
      label: "Charges on receipts",
      value: activity ? formatAmount(activity.fees) : "—",
      change: activity ? amountChange(activity.fees, activity.previousFees) : null,
      note: partialReceipts ?? "Total charges the service recorded",
    },
  ];
}

/**
 * The Collections overview: how much came in, how many payment requests were made and how they
 * ended, and when, for today, the last 3, 7, 30 or 90 days or a custom range, against the same
 * number of days before. Everything is
 * read live from collection-service; a failing call breaks only the cards that needed it.
 */
export function CollectionsOverview({
  initial,
  initialError,
}: {
  initial: Overview | null;
  initialError: string | null;
}) {
  const [data, setData] = useState(initial);
  const [selection, setSelection] = useState<OverviewSelection>(
    initial?.preset === "custom"
      ? { preset: "custom", ...initial.period }
      : { preset: (initial?.preset as Exclude<OverviewPreset, "custom">) ?? "7" }
  );
  // The switch's own value: "custom" shows the date picker before a range is loaded.
  const [choice, setChoice] = useState<OverviewPreset>(selection.preset);
  const [range, setRange] = useState(initial?.period ?? { fromDay: "", toDay: "" });
  const [error, setError] = useState(initialError);
  const [pending, startTransition] = useTransition();
  const latest = useRef(0);

  const load = (next: OverviewSelection) => {
    setSelection(next);
    setChoice(next.preset);
    const ticket = ++latest.current;
    startTransition(async () => {
      const reply = await loadOverviewAction(next);
      if (ticket !== latest.current) return;
      if (reply.success) {
        setData(reply.data);
        setRange(reply.data.period);
        setError(null);
      } else setError(reply.message);
    });
  };
  const reload = () => load(selection);

  const choose = (value: string) => {
    const next = value as OverviewPreset;
    if (next === "custom") {
      // Start from the days on screen; the range loads once both ends are picked.
      setChoice("custom");
      if (data) setRange(data.period);
      return;
    }
    load({ preset: next });
  };
  const pickRange = (picked: { from: string; to: string }) => {
    setRange({ fromDay: picked.from, toDay: picked.to });
    if (!picked.from || !picked.to) return;
    const problem = customRangeProblem({ fromDay: picked.from, toDay: picked.to });
    if (problem) setError(problem);
    else load({ preset: "custom", fromDay: picked.from, toDay: picked.to });
  };

  // Labels follow what is on screen, not what is being picked.
  const shown = data ? data.period : null;
  const against = shown ? againstName(shown) : "previous period";
  const activity = data?.activity.ok ? data.activity.data : null;
  const requests = data?.requests.ok ? data.requests.data.now : null;
  const receipts = data?.receipts.ok ? data.receipts.data.now : null;
  const period = data ? periodName(data.preset, data.period) : "This period";
  const perBucket = activity?.unit === "hour" ? "Per hour (UTC)" : "Per day (UTC)";
  const partialRequests = activity && coverageNote(activity.coverage.requests, "payment requests");

  return (
    <section
      aria-label="Collections overview"
      aria-busy={pending}
      data-surface="dashboard"
      className="mb-8 flex flex-col gap-5"
    >
      <h2 className="sr-only">Collections overview</h2>
      <PeriodBar
        label={period}
        against={against}
        caption={`Live from collection-service, against the ${against}. Days are UTC, as the service counts them.${
          data ? ` Updated ${formatDateTime(data.generatedAt)}.` : ""
        }`}
        controls={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedFilter
              look="capsule"
              label="Period"
              value={choice}
              onChange={choose}
              options={OVERVIEW_PRESETS.map((value) => ({
                value,
                label:
                  value === "today" ? "Today" : value === "custom" ? "Custom" : `${value} days`,
              }))}
            />
            {choice === "custom" && (
              <DateRangePicker
                compact
                value={{ from: range.fromDay, to: range.toDay }}
                onChange={pickRange}
                maxDays={MAX_OVERVIEW_DAYS}
                hint={`UTC days, up to ${MAX_OVERVIEW_DAYS} · up to ${utcToday()}`}
                busy={pending}
              />
            )}
            <RefreshButton onClick={reload} busy={pending} />
          </div>
        }
      />

      {error && (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="outline" size="sm" onClick={reload}>
              Try again
            </Button>
          }
        >
          {error}
        </AlertBanner>
      )}
      {data && !data.requests.ok && (
        <ServiceErrorNotice error={data.requests.error} onRetry={reload} />
      )}

      {data && <PeriodStatement figures={figures(data)} against={against} />}

      {data && (
        <>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <ChartCard
              title="Money received"
              note={`${perBucket}, this period against the ${against}`}
              period={period}
              action={{ href: "/collections/payments", label: "View received payments" }}
            >
              {!data.activity.ok ? (
                <ServiceErrorNotice error={data.activity.error} onRetry={reload} />
              ) : data.activity.data.coverage.receipts[1] === 0 &&
                data.activity.data.buckets.every((bucket) => bucket.previousReceivedSize === 0) ? (
                <Empty>No payments received in this period or the one before.</Empty>
              ) : (
                <MoneyAreaChart
                  label="Received"
                  previousLabel={`The ${against}`}
                  caption={
                    coverageNote(data.activity.data.coverage.receipts, "receipts") ??
                    "Every C2B receipt the service holds for the period."
                  }
                  columns={data.activity.data.buckets.map((bucket) => ({
                    label: bucket.label,
                    amount: bucket.receivedSize,
                    display: formatAmount(bucket.received),
                    previous: bucket.previousReceivedSize,
                    previousDisplay: formatAmount(bucket.previousReceived),
                  }))}
                />
              )}
            </ChartCard>

            <ChartCard
              title="Payment requests by status"
              note="Exact counts from the service"
              period={period}
              action={{ href: "/collections/requests", label: "View payment requests" }}
            >
              {requests ? (
                <DonutChart
                  slices={statusSlices("requests", requests)}
                  centre={{ value: formatCount(requests.total), label: "requests" }}
                  empty="No payment requests in this period."
                />
              ) : (
                <Empty>Counts are unavailable: see the error above.</Empty>
              )}
            </ChartCard>
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <ChartCard
              title="Payment requests by outcome"
              note={`${perBucket}${partialRequests ? ` · ${partialRequests}` : ""}`}
              period={period}
            >
              {!data.activity.ok ? (
                <ServiceErrorNotice error={data.activity.error} onRetry={reload} />
              ) : (
                <StackedCountChart
                  buckets={data.activity.data.buckets.map((bucket) => ({
                    key: bucket.key,
                    label: bucket.label,
                    success: bucket.success,
                    failed: bucket.failed,
                    open: bucket.open,
                    other: bucket.other,
                  }))}
                  series={[
                    { key: "success", label: LABELS.success, hue: "teal" },
                    { key: "failed", label: LABELS.failed, hue: "red" },
                    { key: "open", label: LABELS.open, hue: "amber" },
                    { key: "other", label: LABELS.other, hue: "grey" },
                  ]}
                  empty="No payment requests in this period."
                />
              )}
            </ChartCard>

            <ChartCard
              title="Success rate"
              note="Paid of those that ended (paid or failed)"
              period={period}
            >
              {activity ? (
                <RateLineChart
                  label="Success rate"
                  empty="Nothing ended in this period yet."
                  points={activity.buckets.map((bucket) => ({
                    key: bucket.key,
                    label: bucket.label,
                    rate: bucket.rateBps === null ? null : bucket.rateBps / 100,
                    display: formatRate(bucket.rateBps),
                    detail: formatCount(bucket.success + bucket.failed),
                  }))}
                />
              ) : (
                <Empty>Unavailable: see the error above.</Empty>
              )}
            </ChartCard>
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <ChartCard
              title="Busiest hours"
              note="Payment requests by hour of the day, East Africa Time"
              period={period}
            >
              {activity ? (
                <ColumnChart
                  label="Payment requests"
                  empty="No payment requests in this period."
                  caption={partialRequests ?? undefined}
                  columns={activity.hours.map((value, hour) => ({
                    key: String(hour),
                    label: `${String(hour).padStart(2, "0")}:00`,
                    value,
                  }))}
                />
              ) : (
                <Empty>Unavailable: see the error above.</Empty>
              )}
            </ChartCard>

            <ChartCard title="By payment mode" note="Exact counts from the service" period={period}>
              {requests?.byMode ? (
                <BreakdownList
                  empty="No payment requests in this period."
                  rows={requests.byMode
                    .filter((item) => item.count > 0)
                    .map((item) => ({
                      key: item.mode,
                      label: PAYMENT_MODE_LABELS[item.mode] ?? item.mode,
                      value: formatCount(item.count),
                      share: requests.total ? (item.count / requests.total) * 100 : 0,
                      detail: `${formatRate(
                        requests.total ? Math.round((item.count * 10_000) / requests.total) : null
                      )} of requests`,
                    }))}
                />
              ) : (
                <Empty>Unavailable: see the error above.</Empty>
              )}
            </ChartCard>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <ChartCard
              title="Received payments by status"
              note="Exact counts from the service"
              period={period}
              action={{ href: "/collections/payments", label: "View received payments" }}
            >
              {!data.receipts.ok ? (
                <ServiceErrorNotice error={data.receipts.error} onRetry={reload} />
              ) : (
                <BreakdownList
                  empty="No payments received in this period."
                  rows={data.receipts.data.now.byStatus
                    .filter((item) => item.count > 0)
                    .sort((a, b) => b.count - a.count)
                    .map((item) => {
                      const look = statusLook(STATUS_LOOKS.receipts, item.status);
                      const total = receipts?.total ?? 0;
                      return {
                        key: item.status,
                        label: look.label,
                        value: formatCount(item.count),
                        share: total ? (item.count / total) * 100 : 0,
                        tone: look.tone === "danger" ? ("danger" as const) : undefined,
                      };
                    })}
                />
              )}
            </ChartCard>

            <ChartCard
              title="Why payment requests fail"
              note={partialRequests ?? "The service's own reasons, most common first"}
              period={period}
              action={{ href: "/collections/lookup-reports", label: "Open lookup reports" }}
            >
              {activity ? (
                <BreakdownList
                  empty="Nothing failed in this period."
                  rows={activity.reasons.map((reason) => {
                    const failed = activity.reasons.reduce((sum, item) => sum + item.count, 0);
                    return {
                      key: reason.label,
                      label: reason.label,
                      value: formatCount(reason.count),
                      share: failed ? (reason.count / failed) * 100 : 0,
                      tone: "danger" as const,
                    };
                  })}
                />
              ) : (
                <Empty>Unavailable: see the error above.</Empty>
              )}
            </ChartCard>
          </div>
        </>
      )}
    </section>
  );
}
