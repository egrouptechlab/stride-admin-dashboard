"use client";
import {
  Banknote,
  Landmark,
  Layers,
  PiggyBank,
  Receipt,
  Stamp,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { GroupedBarChart } from "@/components/dashboard/bar-chart";
import { ChartCard } from "@/components/dashboard/chart-card";
import { ColumnChart } from "@/components/dashboard/column-chart";
import { AttentionList } from "@/components/dashboard/attention-list";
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
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import { RankedTable } from "@/components/dashboard/ranked-table";
import { Money } from "@/components/ui/money";
import { MoneyAreaChart } from "@/components/dashboard/trend-charts";
import { comparisonLabel, moneyLineColumns } from "@/lib/dashboard-series";
import { formatMoney } from "@/lib/money";
import { eatDayToUtcRange } from "@/lib/time";
import { cn } from "@/lib/utils";
import { loadFinanceDashboardAction } from "../actions";
import {
  clearingCurrencies,
  financeAttention,
  floatCurrencies,
  ledgerBreaksColumns,
  merchantBalanceCurrencies,
  revenueCurrencies,
  topChargeTypes,
} from "../dashboard";
import {
  amountChange,
  balancesHref,
  findingsHref,
  type FinanceDashboard,
  type NetRevenueBucket,
  type RevenueTotals,
} from "../model";

/** The dashboard's loader in the shape the shared period hook expects. */
async function loadPeriod(period: DashboardPeriod) {
  const reply = await loadFinanceDashboardAction(period);
  return reply.success
    ? { success: true, message: "OK", data: reply.data }
    : { success: false, message: reply.message, data: null };
}

const netOf = (bucket: NetRevenueBucket) =>
  bucket.netRevenue.map((item) => ({ ...item, count: 0 }));

/**
 * The Finance home, live from the ledger, laid out as the Collections and Payouts overviews are:
 * the period bar, the figure cards against the previous period of equal length, then wide and
 * narrow pairs of cards: net revenue over time beside each currency's totals, and this period's
 * revenue and costs against the last beside what waits for finance now.
 */
export function FinanceDashboardView({
  initial,
  initialPeriod,
  initialError,
  today,
}: {
  initial: FinanceDashboard | null;
  initialPeriod: DashboardPeriod;
  initialError: string | null;
  today: string;
}) {
  const { preset, setPreset, period, setPeriod, data, error, loading } = useDashboardPeriod(
    initial,
    initialPeriod,
    loadPeriod,
    "today",
    initialError
  );
  const against = previousPeriodLabel(period);
  const label = periodLabel(preset, period);
  // Names where the previous period was cut, should the service compare to the same elapsed time.
  const comparedWith = data
    ? comparisonLabel(
        against,
        data.previousPeriod,
        eatDayToUtcRange(period.fromDay, period.toDay).from
      )
    : against;

  return (
    <section
      aria-label="Finance dashboard"
      data-surface="dashboard"
      aria-busy={loading}
      className="flex flex-col gap-5"
    >
      <h2 className="sr-only">Finance dashboard</h2>
      {data && <AttentionList items={financeAttention(data).filter((item) => item.waiting)} />}
      <PeriodBar
        label={label}
        against={comparedWith}
        controls={
          <PeriodControls
            today={today}
            preset={preset}
            setPreset={setPreset}
            period={period}
            setPeriod={setPeriod}
            loading={loading}
          />
        }
      />
      {error && <DashboardError message={error} />}

      {data && (
        <div className={cn("flex flex-col gap-5 transition-opacity", loading && "opacity-60")}>
          <PeriodStatement
            title="This period"
            subtitle={`· Compared with ${comparedWith}`}
            figures={figures(data)}
            against={comparedWith}
          />
          <div className={PAIR}>
            <ChartCard
              title="Net revenue"
              hue="blue"
              period={label}
              className="min-h-112"
              action={{
                href: `/finance/revenue?from=${period.fromDay}&to=${period.toDay}`,
                label: "View revenue",
              }}
            >
              <NetRevenueChart data={data} against={against} />
            </ChartCard>
            <ChartCard title="By currency" hue="violet" period={label}>
              <CurrencyTable rows={data.revenue} />
            </ChartCard>
          </div>
          <div className={PAIR}>
            <ChartCard
              title="Revenue and costs"
              hue="teal"
              period={`${label} vs ${against}`}
              className="min-h-112"
            >
              <RevenueAgainstBefore data={data} against={against} />
            </ChartCard>
            <ChartCard title="Reconciliation breaks by check" hue="red" period="Right now">
              <LedgerBreaksChart data={data} />
            </ChartCard>
          </div>
          <ChartCard
            title="Top charge types"
            hue="orange"
            period={label}
            action={{ href: "/finance/revenue", label: "View revenue" }}
          >
            <ChargeTypeTable data={data} />
          </ChartCard>
        </div>
      )}
    </section>
  );
}

/** Wide card beside a narrow one, as on the other overviews. */
const PAIR = "grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]";

const openFindings = (data: FinanceDashboard) =>
  Object.values(data.waiting.openFindings).reduce((sum, rule) => sum + rule.count, 0);

/** The period's revenue in its leading currency, each figure against the previous period. */
function figures(data: FinanceDashboard): StatementFigure[] {
  const { main, now, before, others } = revenueCurrencies(data);
  const currency = main?.currency ?? "";
  const money = (amount: string | undefined) => (now ? formatMoney(amount ?? "0", currency) : "—");
  const href = "/finance/revenue";
  const trend = main
    ? moneyLineColumns(data.series, data.previousSeries, data.unit, currency, netOf)
    : null;
  const findings = openFindings(data);
  const { main: merchantMain, others: merchantOthers } = merchantBalanceCurrencies(data);
  const frozenMerchants = data.merchantBalances.totalsByStatus.FROZEN ?? 0;
  const { main: floatMain, others: floatOthers } = floatCurrencies(data);
  const { main: clearingMain, others: clearingOthers } = clearingCurrencies(data);
  const { staleFloatAccounts, staleClearingAccounts } = data.floatPosition;
  return [
    {
      id: "net",
      label: "Net revenue",
      icon: Wallet,
      hue: "blue",
      href,
      value: now ? formatMoney(now.netRevenue, currency) : "None yet",
      note: others.length ? `+${others.length} currency` : undefined,
      warn: Boolean(now && now.netRevenue.startsWith("-")),
      change: amountChange(now?.netRevenue ?? "0.00", before?.netRevenue, { positiveBase: true }),
      trend: trend
        ? {
            now: trend.map((column) => column.amount),
            before: trend.map((column) => column.previous),
          }
        : undefined,
    },
    {
      id: "fees",
      label: "Fee revenue",
      icon: Receipt,
      hue: "teal",
      href,
      value: money(now?.feeRevenue),
      change: amountChange(now?.feeRevenue ?? "0.00", before?.feeRevenue),
    },
    {
      id: "provider",
      label: "Provider fees",
      icon: Landmark,
      hue: "orange",
      href,
      value: money(now?.providerFeeExpense),
      change: amountChange(now?.providerFeeExpense ?? "0.00", before?.providerFeeExpense),
      good: "down",
    },
    {
      id: "duty",
      label: "Excise duty",
      icon: Stamp,
      hue: "violet",
      href,
      value: money(now?.exciseDuty),
      change: amountChange(now?.exciseDuty ?? "0.00", before?.exciseDuty),
      good: "down",
    },
    {
      id: "findings",
      label: "Open findings",
      icon: TriangleAlert,
      hue: findings ? "red" : "teal",
      href: findingsHref(),
      value: String(findings),
      warn: findings > 0,
    },
    {
      id: "merchantBalances",
      label: "Merchant balances",
      icon: PiggyBank,
      hue: "teal",
      href: balancesHref(),
      value: merchantMain ? formatMoney(merchantMain.amount, merchantMain.currency) : "None yet",
      note:
        [
          frozenMerchants > 0
            ? `${frozenMerchants} merchant${frozenMerchants === 1 ? "" : "s"} frozen`
            : "",
          merchantOthers.length ? `+${merchantOthers.length} currency` : "",
        ]
          .filter(Boolean)
          .join(" · ") || undefined,
      warn: frozenMerchants > 0,
    },
    {
      id: "payoutFloat",
      label: "Payout float",
      icon: Banknote,
      hue: "blue",
      href: "/finance/float",
      value: floatMain ? formatMoney(floatMain.amount, floatMain.currency) : "None yet",
      note: floatOthers.length ? `+${floatOthers.length} currency` : undefined,
      warn: staleFloatAccounts > 0,
    },
    {
      id: "collectionClearing",
      label: "Collection clearing",
      icon: Layers,
      hue: "amber",
      href: "/finance/float",
      value: clearingMain ? formatMoney(clearingMain.amount, clearingMain.currency) : "None yet",
      note: clearingOthers.length ? `+${clearingOthers.length} currency` : undefined,
      warn: staleClearingAccounts > 0,
    },
  ];
}

/** Each currency's fee and net revenue for the period, as the service sent them. */
function CurrencyTable({ rows }: { rows: readonly RevenueTotals[] }) {
  return (
    <RankedTable
      caption="Revenue per currency"
      columns={["Currency", "Fee revenue", "Net revenue"]}
      empty="Nothing earned in the period."
      rows={rows.map((row) => ({
        key: row.currency,
        name: row.currency,
        href: "/finance/revenue",
        cells: [
          <Money key="fee" amount={row.feeRevenue} currency={row.currency} />,
          <Money key="net" amount={row.netRevenue} currency={row.currency} />,
        ],
      }))}
    />
  );
}

/** The charge types earning the most fee revenue this period, in the leading currency. */
function ChargeTypeTable({ data }: { data: FinanceDashboard }) {
  const { main } = revenueCurrencies(data);
  const rows = main ? topChargeTypes(data, 5) : [];
  return (
    <RankedTable
      caption="Top charge types by fee revenue"
      columns={["Charge type", "Charges", "Revenue"]}
      empty="Nothing earned in the period."
      rows={rows.map((row) => ({
        key: String(row.chargeTypeId),
        name: row.chargeTypeName ?? `#${row.chargeTypeId}`,
        href: "/finance/revenue",
        cells: [
          <span key="count" className="figures">
            {row.count.toLocaleString("en-GB")}
          </span>,
          <Money key="amount" amount={row.cents} currency={main?.currency ?? ""} />,
        ],
      }))}
    />
  );
}

/**
 * This period's revenue and costs beside the previous period's, in the leading currency. Bar
 * lengths are drawn from the amounts; every figure shown is the service's exact one.
 */
function RevenueAgainstBefore({ data, against }: { data: FinanceDashboard; against: string }) {
  const { main, now, before } = revenueCurrencies(data);
  if (!main || (!now && !before))
    return <Empty>Nothing earned or charged in this or the previous period.</Empty>;
  const currency = main.currency;
  const lines: { key: keyof RevenueTotals; label: string }[] = [
    { key: "feeRevenue", label: "Fee revenue" },
    { key: "providerFeeExpense", label: "Provider fees" },
    { key: "netRevenue", label: "Net revenue" },
    { key: "exciseDuty", label: "Excise duty" },
    { key: "partnerCommission", label: "Partner commission" },
  ];
  const amount = (row: RevenueTotals | undefined, key: keyof RevenueTotals) =>
    row ? row[key] : "0.00";
  return (
    <GroupedBarChart
      height={360}
      empty="Nothing earned or charged in the period."
      caption={`${currency}, this period against the ${against}`}
      series={[
        { label: "This period", hue: "blue" },
        { label: `The ${against}`, hue: "grey" },
      ]}
      groups={lines.map((line) => ({
        key: line.key,
        label: line.label,
        // Sizes the bars only; the figures below are formatted from the exact strings.
        a: Math.max(0, Number(amount(now, line.key))),
        b: Math.max(0, Number(amount(before, line.key))),
        detail: [
          { label: "This period", value: formatMoney(amount(now, line.key), currency) },
          { label: `The ${against}`, value: formatMoney(amount(before, line.key), currency) },
        ],
      }))}
    />
  );
}

/** How many of the ledger's own checks are failing right now, independent of the period on screen. */
function LedgerBreaksChart({ data }: { data: FinanceDashboard }) {
  return (
    <ColumnChart
      columns={ledgerBreaksColumns(data)}
      label="Breaks"
      empty="The ledger balances everywhere."
      caption="Trial balance, unbalanced entries and balance mismatches, right now"
    />
  );
}

function NetRevenueChart({ data, against }: { data: FinanceDashboard; against: string }) {
  const { main, now, others } = revenueCurrencies(data);
  if (!main || (!now && !data.previousRevenue.length))
    return <Empty>Nothing earned or charged in the period.</Empty>;
  return (
    <MoneyAreaChart
      height={360}
      columns={moneyLineColumns(data.series, data.previousSeries, data.unit, main.currency, netOf)}
      label="Net revenue"
      previousLabel={`The ${against}`}
      caption={`${main.currency} per ${data.unit}${
        others.length ? ` · ${others.join(", ")} not charted` : ""
      }`}
    />
  );
}
