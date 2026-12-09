import { formatMoney } from "@/lib/money";
import { toCents, type CurrencyAmount, type EntryRow } from "../model";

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

/** Sums displayed journal amounts, including reserve/release postings, never payment volume. */
export function journalPageTile(
  rows: readonly Pick<EntryRow, "sourceSystem" | "currency" | "totalAmount">[] | undefined,
  source: "COLLECTION" | "PAYOUT"
): { value: string; note: string } {
  const note = "This page only";
  if (!rows) return { value: "—", note };
  const totals = new Map<string, bigint>();
  for (const row of rows) {
    if (row.sourceSystem !== source) continue;
    const cents = toCents(row.totalAmount);
    if (cents === null) {
      return { value: "Unavailable", note: "A page amount cannot be totalled exactly" };
    }
    totals.set(row.currency, (totals.get(row.currency) ?? BigInt(0)) + cents);
  }
  if (!totals.size) return { value: "No entries", note };
  return {
    value: Array.from(totals, ([currency, cents]) => {
      const absolute = cents < BigInt(0) ? -cents : cents;
      const amount = `${cents < BigInt(0) ? "-" : ""}${absolute / BigInt(100)}.${String(
        absolute % BigInt(100)
      ).padStart(2, "0")}`;
      return formatMoney(amount, currency);
    }).join("\n"),
    note,
  };
}
