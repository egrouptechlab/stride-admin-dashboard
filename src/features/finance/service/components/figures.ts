import { formatMoney } from "@/lib/money";
import type { CurrencyAmount } from "../model";

/**
 * What an amount card shows from the service's per-currency sums: the first currency (the
 * service orders them) and, in the note, the others with their amounts, so no money is hidden and
 * nothing is added across currencies. Before the report loads (or when it failed) the card shows
 * a dash: "None" would claim something the service never said.
 */
export function amountsTile(
  amounts: readonly CurrencyAmount[] | undefined,
  filtered: boolean
): { value: string; note?: string } {
  if (!amounts) return { value: "—" };
  const [main, ...others] = amounts;
  if (!main) return { value: "None", note: filtered ? "For these filters" : undefined };
  return {
    value: formatMoney(main.amount, main.currency),
    note: others.length
      ? `Also ${others.map((item) => formatMoney(item.amount, item.currency)).join(", ")}`
      : undefined,
  };
}
