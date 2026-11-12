"use client";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "@/lib/money";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { chartCurrency, moneyColumns, requestColumns } from "../dashboard-charts";
import { REQUEST_LOOKS, SOURCE_LABELS, type CollectionsDashboard, type MoneyCount } from "../model";

/*
 * Charts for the collections overview (contract → Analytics fields), drawn with Recharts. Colours
 * come from tokens through `currentColor`: a mark's class sets its colour, so no hex lives here.
 * Status colours appear only where the series is a status; plain magnitudes are brand blue.
 */

const HEIGHT = 220;
/** Server render and first paint use this size, so there is no zero-size warning or layout jump. */
const INITIAL = { width: 560, height: HEIGHT };
const axisTick = { className: "fill-psp-muted text-[11.5px]" };
/** Thin marks with a 2px surface gap between stacked segments (dataviz → marks). */
const barMarks = "[&_.recharts-rectangle]:stroke-white [&_.recharts-rectangle]:stroke-2";

const STATUS_INK: Record<string, string> = {
  SUCCESS: "text-psp-success",
  PENDING: "text-psp-warning",
  FAILED: "text-psp-danger",
  EXPIRED: "text-psp-muted",
  CANCELLED: "text-psp-line-strong",
};

const compact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 });

/** The hover card every chart shares: the bucket or row name, then each value with its key. */
function TipCard({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: string; ink: string }[];
}) {
  return (
    <div className="rounded-xl border border-psp-line bg-white px-3 py-2 text-[12.5px] shadow-lg">
      <p className="mb-1 font-semibold text-psp-ink">{title}</p>
      {rows.map((row) => (
        <p key={row.label} className="flex items-center gap-2 text-psp-body">
          <span aria-hidden="true" className={cn("size-2 rounded-full bg-current", row.ink)} />
          {row.label}
          <span className="ml-auto pl-3 font-semibold tabular-nums text-psp-ink">{row.value}</span>
        </p>
      ))}
    </div>
  );
}

/** A legend in HTML: a swatch and a label per series, text in ink tokens (never the series colour). */
function Legend({ items }: { items: { label: string; ink: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-psp-body">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("size-2.5 rounded-sm bg-current", item.ink)} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** Money received per hour, day or week, in the period's main currency. */
export function MoneyTrend({ series }: { series: CollectionsDashboard["series"] }) {
  const currency = chartCurrency(series.buckets);
  if (!currency) return <p className="text-sm text-psp-muted">No money received in the period.</p>;
  const columns = moneyColumns(series.buckets, series.unit, currency);
  const others = new Set(
    series.buckets.flatMap((bucket) => bucket.received.map((item) => item.currency))
  );
  others.delete(currency);
  return (
    <figure className="flex flex-col gap-2">
      <div style={{ height: HEIGHT }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL}>
          <BarChart data={columns} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} className="[&_line]:stroke-psp-divider" />
            <XAxis
              dataKey="label"
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              minTickGap={12}
            />
            <YAxis
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              width={44}
              tickFormatter={(value: number) => compact.format(value)}
            />
            <Tooltip
              cursor={{ className: "fill-psp-canvas" }}
              content={({ active, payload }) => {
                const row = active && payload?.[0]?.payload;
                return row ? (
                  <TipCard
                    title={row.label}
                    rows={[{ label: "Received", value: row.display, ink: "text-psp-brand" }]}
                  />
                ) : null;
              }}
            />
            <Bar
              dataKey="amount"
              name="Received"
              fill="currentColor"
              className="text-psp-brand"
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="text-[12.5px] text-psp-muted">
        {currency} per {series.unit}
        {others.size > 0 && ` · ${[...others].join(", ")} not charted; see the paybill table`}
      </figcaption>
    </figure>
  );
}

/** Payment requests per bucket: paid, still pending and ended unpaid, stacked. */
export function RequestTrend({ series }: { series: CollectionsDashboard["series"] }) {
  const columns = requestColumns(series.buckets, series.unit);
  if (!columns.some((column) => column.paid + column.pending + column.failed))
    return <p className="text-sm text-psp-muted">No payment requests in the period.</p>;
  const keys = [
    { key: "paid", label: "Paid", ink: "text-psp-success" },
    { key: "pending", label: "Pending", ink: "text-psp-warning" },
    { key: "failed", label: "Failed, expired or cancelled", ink: "text-psp-danger" },
  ] as const;
  return (
    <figure className="flex flex-col gap-2">
      <Legend items={keys.map(({ label, ink }) => ({ label, ink }))} />
      <div style={{ height: HEIGHT }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL}>
          <BarChart data={columns} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} className="[&_line]:stroke-psp-divider" />
            <XAxis
              dataKey="label"
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              minTickGap={12}
            />
            <YAxis
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              width={32}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ className: "fill-psp-canvas" }}
              content={({ active, payload }) => {
                const row = active && payload?.[0]?.payload;
                return row ? (
                  <TipCard
                    title={row.label}
                    rows={keys.map(({ key, label, ink }) => ({
                      label,
                      ink,
                      value: String(row[key]),
                    }))}
                  />
                ) : null;
              }}
            />
            {keys.map(({ key, label, ink }, index) => (
              <Bar
                key={key}
                dataKey={key}
                name={label}
                stackId="requests"
                fill="currentColor"
                className={cn(ink, barMarks)}
                radius={index === keys.length - 1 ? [4, 4, 0, 0] : 0}
                maxBarSize={28}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

/** Requests by status as a ring with the total inside; each legend row opens the filtered list. */
export function StatusRing({
  byStatus,
  total,
  days,
}: {
  byStatus: Record<string, number>;
  total: number;
  days: string;
}) {
  const slices = Object.entries(byStatus)
    .filter(([, count]) => count > 0)
    .map(([status, count]) => ({ status, count, look: statusLook(REQUEST_LOOKS, status) }));
  if (!slices.length)
    return <p className="text-sm text-psp-muted">No payment requests in the period.</p>;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative size-[180px] shrink-0">
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ width: 180, height: 180 }}
        >
          <PieChart>
            <Pie
              data={slices}
              dataKey="count"
              nameKey="status"
              innerRadius={58}
              outerRadius={84}
              paddingAngle={slices.length > 1 ? 2 : 0}
              cornerRadius={4}
              stroke="none"
              isAnimationActive={false}
            >
              {slices.map((slice) => (
                <Cell
                  key={slice.status}
                  fill="currentColor"
                  className={STATUS_INK[slice.status] ?? "text-psp-muted"}
                />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const slice = active && payload?.[0]?.payload;
                return slice ? (
                  <TipCard
                    title={slice.look.label}
                    rows={[
                      {
                        label: "Requests",
                        value: String(slice.count),
                        ink: STATUS_INK[slice.status] ?? "text-psp-muted",
                      },
                    ]}
                  />
                ) : null;
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <strong className="font-heading text-[26px] leading-none font-bold tabular-nums text-psp-ink">
            {total}
          </strong>
          <span className="text-[12px] text-psp-muted">requests</span>
        </span>
      </div>
      <ul className="flex w-full flex-col">
        {slices.map((slice) => (
          <li key={slice.status}>
            <Link
              href={`/collections/requests?status=${slice.status}&${days}`}
              className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-psp-surface"
            >
              <span className="flex items-center gap-2 text-[14px] text-psp-ink-soft">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2.5 rounded-sm bg-current",
                    STATUS_INK[slice.status] ?? "text-psp-muted"
                  )}
                />
                {slice.look.label}
              </span>
              <span className="font-semibold tabular-nums">
                {slice.count}
                <span className="ml-2 text-[12.5px] font-normal text-psp-muted">
                  {Math.round((slice.count * 100) / total)}%
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Money received split by one dimension (source or provider): a horizontal bar per row. */
export function MoneySplit({
  rows,
  empty,
}: {
  rows: (MoneyCount & { name: string })[];
  empty: string;
}) {
  const currency = rows[0]?.currency;
  const shown = rows.filter((row) => row.currency === currency);
  if (!currency) return <p className="text-sm text-psp-muted">{empty}</p>;
  const data = shown
    .map((row) => ({
      ...row,
      value: Number(row.amount),
      display: formatMoney(row.amount, row.currency),
    }))
    .sort((a, b) => b.value - a.value);
  return (
    <figure className="flex flex-col gap-2">
      <div style={{ height: Math.max(88, data.length * 44) }}>
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ width: 560, height: 120 }}
        >
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 0, right: 96, bottom: 0, left: 0 }}
          >
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey="name"
              width={150}
              tick={{ className: "fill-psp-ink-soft text-[13px]" }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ className: "fill-psp-canvas" }}
              content={({ active, payload }) => {
                const row = active && payload?.[0]?.payload;
                return row ? (
                  <TipCard
                    title={row.name}
                    rows={[
                      { label: "Received", value: row.display, ink: "text-psp-brand" },
                      { label: "Payments", value: String(row.count), ink: "text-psp-brand" },
                    ]}
                  />
                ) : null;
              }}
            />
            <Bar
              dataKey="value"
              fill="currentColor"
              className="text-psp-brand"
              radius={[0, 4, 4, 0]}
              barSize={18}
            >
              <LabelList
                dataKey="display"
                position="right"
                className="fill-psp-ink text-[12.5px] font-semibold"
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {rows.length > shown.length && (
        <figcaption className="text-[12.5px] text-psp-muted">
          {currency} only; other currencies in the paybill table
        </figcaption>
      )}
    </figure>
  );
}

export const sourceRows = (rows: CollectionsDashboard["receivedBySource"]) =>
  rows.map((row) => ({ ...row, name: SOURCE_LABELS[row.source] ?? row.source }));
export const providerRows = (rows: CollectionsDashboard["receivedByProvider"]) =>
  rows.map((row) => ({ ...row, name: row.providerName }));
