import { BanknoteArrowUp, HandCoins, Wallet } from "lucide-react";
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import type { ServiceRead } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { formatCount } from "@/features/collections/service/model";
import { addMoney, formatMoney } from "@/lib/money";
import type { MerchantBalance, TotalStat } from "../model";

const amount = (value: string | null, currency: string) =>
  value === null ? "—" : formatMoney(value, currency);

/** "From the newest 1,000 of 3,210 payouts", when the rows read are only part of the all-time total. */
function coverageNote([read, total]: readonly [number, number], what: string): string | null {
  return read < total
    ? `From the newest ${formatCount(read)} of ${formatCount(total)} ${what}`
    : null;
}

/** `available` plus `reserved`: the ledger's true balance, not just what the merchant can draw on now. */
function actualAmount(balance: MerchantBalance): string {
  if (balance.available === null || balance.reserved === null) return "—";
  const total = addMoney(balance.available, balance.reserved);
  return total === null ? "—" : formatMoney(total, balance.currencyCode);
}

/** One currency's balance as two figures: what the merchant can draw on now, and its true total. */
function balanceFigures(balances: readonly MerchantBalance[]): StatementFigure[] {
  return balances.flatMap((balance) => [
    {
      id: `${balance.currencyCode}-available`,
      icon: Wallet,
      hue: "blue" as const,
      label: `${balance.currencyCode} available balance`,
      value: amount(balance.available, balance.currencyCode),
      note: "What you can draw on now",
    },
    {
      id: `${balance.currencyCode}-actual`,
      icon: Wallet,
      hue: "teal" as const,
      label: `${balance.currencyCode} actual balance`,
      value: actualAmount(balance),
      note: "Available plus what's reserved",
    },
  ]);
}

/**
 * A count plus its money total, as one card: the exact count as the value, the amount (by
 * currency, when there's more than one) as the note, since the money is summed over sampled rows
 * rather than an exact service total (see `TotalStat`). May have failed independently of the
 * others: the service's own exact total.
 */
function totalFigure(
  total: ServiceRead<TotalStat>,
  options: {
    id: string;
    icon: StatementFigure["icon"];
    hue: StatementFigure["hue"];
    label: string;
    what: string;
  }
): StatementFigure {
  const { what, ...figure } = options;
  if (!total.ok)
    return { ...figure, value: "Unavailable", note: total.error.message, warn: true };
  const { count, amounts, coverage } = total.data;
  const amountText = amounts.length
    ? amounts.map((entry) => formatMoney(entry.amount, entry.currencyCode)).join(" · ")
    : null;
  const partial = coverageNote(coverage, what);
  const note = [amountText, partial].filter(Boolean).join(" · ") || undefined;
  return { ...figure, value: formatCount(count), note, warn: Boolean(partial) };
}

/**
 * The merchant's own stat cards at the top of every tab (MER-01): the available and actual
 * balance by currency, as the design's period-figure cards (exactly as Finance's own balance
 * cards show available and reserved), plus each service's own exact total payouts and
 * collections — never a sum of any one page's rows.
 */
export function BalanceCards({
  balances,
  stats,
}: {
  balances: ServiceRead<MerchantBalance[]>;
  stats: { totalPayouts: ServiceRead<TotalStat>; totalCollections: ServiceRead<TotalStat> };
}) {
  const counts: StatementFigure[] = [
    totalFigure(stats.totalPayouts, {
      id: "total-payouts",
      icon: BanknoteArrowUp,
      hue: "violet",
      label: "All-time payouts",
      what: "payouts",
    }),
    totalFigure(stats.totalCollections, {
      id: "total-collections",
      icon: HandCoins,
      hue: "amber",
      label: "All-time collections",
      what: "collections",
    }),
  ];
  if (!balances.ok)
    return (
      <div className="flex flex-col gap-3">
        <ServiceErrorNotice error={balances.error} />
        <PeriodStatement compact label="All-time totals" figures={counts} />
      </div>
    );
  if (balances.data.length === 0)
    return (
      <div className="flex flex-col gap-3">
        <p className="text-body text-psp-muted">No balance yet: nothing has settled.</p>
        <PeriodStatement compact label="All-time totals" figures={counts} />
      </div>
    );
  return (
    <PeriodStatement
      compact
      label="All-time totals"
      figures={[...balanceFigures(balances.data), ...counts]}
    />
  );
}
