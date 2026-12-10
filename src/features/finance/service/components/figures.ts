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

/**
 * Formats a journal total already summed by currency (`sumEntriesByCurrency`, across every
 * matching page, not just the one shown): "—" before it loads, "No entries" for a real empty
 * match, "Unavailable" when an amount in scope could not be totalled exactly.
 */
export function journalTotalsTile(
  amounts: readonly CurrencyAmount[] | null | undefined,
  note: string
): { value: string; note: string } {
  if (amounts === undefined) return { value: "—", note };
  if (amounts === null) {
    return { value: "Unavailable", note: "An amount cannot be totalled exactly" };
  }
  if (!amounts.length) return { value: "No entries", note };
  return {
    value: amounts.map((item) => formatMoney(item.amount, item.currency)).join("\n"),
    note,
  };
}
