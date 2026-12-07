import { formatMoney } from "@/lib/money";
import type { CurrencyAmount } from "../model";

/**
 * What an amount tile shows from the service's per-currency sums: the first currency (the
 * service orders them), and a note naming the others with their amounts, so no money is hidden
 * and nothing is added across currencies. Before the report loads (or when it failed) the tile
 * shows a dash and no note: "None" would claim something the service never said.
 */
export function amountsTile(
  amounts: readonly CurrencyAmount[] | undefined,
  filtered: boolean
): { value: string; note?: string } {
  if (!amounts) return { value: "—" };
  const [main, ...others] = amounts;
  if (!main) return { value: "—", note: filtered ? "None for these filters" : "None yet" };
  const parts: string[] = [];
  if (others.length)
    parts.push(`Also ${others.map((item) => formatMoney(item.amount, item.currency)).join(", ")}`);
  parts.push(filtered ? "For these filters" : "Every page of the list");
  return { value: formatMoney(main.amount, main.currency), note: parts.join(" · ") };
}
