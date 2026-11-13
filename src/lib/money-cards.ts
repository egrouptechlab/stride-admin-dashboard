/**
 * Money cards above lists (contract → Lists → Money cards). The BFF sums the filtered list per
 * currency; these parse its sums strictly and say what a card shows. Nothing here adds money up.
 */
import { z } from "zod";
import { formatMoney } from "@/lib/money";

/** One currency's sum: how many rows, and their amount (and fees, where the list has them). */
export interface MoneySum {
  currency: string;
  count: number;
  amount: string;
  feeAmount?: string;
}

const whole = z.string().regex(/^\d+$/);
const sumRow = z.object({
  currency: z.string(),
  count: z.number().int().nonnegative(),
  amount: whole,
  fee_amount: whole.optional(),
});

/** The `money` object of a list: each named sum a list of whole-unit rows per currency. */
export function moneyCardsSchema<K extends string>(keys: readonly K[]) {
  return z.object(
    Object.fromEntries(keys.map((key) => [key, z.array(sumRow)])) as Record<
      K,
      z.ZodArray<typeof sumRow>
    >
  );
}

/** The BFF's sums as view models (`fee_amount` → `feeAmount`), money still exact strings. */
export function toMoneyCards<K extends string>(
  money: Record<K, z.infer<typeof sumRow>[]>
): Record<K, MoneySum[]> {
  return Object.fromEntries(
    Object.entries(money).map(([key, rows]) => [
      key,
      (rows as z.infer<typeof sumRow>[]).map(({ fee_amount, ...row }) =>
        fee_amount === undefined ? row : { ...row, feeAmount: fee_amount }
      ),
    ])
  ) as Record<K, MoneySum[]>;
}

/** "3 payments", "1 payment", "1 push": `noun` is given in the plural. */
const plural = (count: number, noun: string) => {
  const one = noun.endsWith("shes") ? noun.slice(0, -2) : noun.replace(/s$/, "");
  return `${count.toLocaleString("en-GB")} ${count === 1 ? one : noun}`;
};

/**
 * What a money card shows: the currency most rows are in, formatted exactly, and a note saying
 * how many rows it adds up, that it follows the filters, and whether other currencies exist.
 */
export function moneyCard(
  sums: readonly MoneySum[],
  noun: string,
  filtered: boolean
): { value: string; note: string } {
  const main = [...sums].sort((a, b) => b.count - a.count)[0];
  if (!main) return { value: "—", note: filtered ? "None for these filters" : "None yet" };
  const others = sums.length - 1;
  const parts = [plural(main.count, noun)];
  if (filtered) parts.push("for these filters");
  if (others) parts.push(`+${others} more ${others === 1 ? "currency" : "currencies"}`);
  return { value: formatMoney(main.amount, main.currency), note: parts.join(" · ") };
}

/** The fee sum in the card's currency, for a fees card beside an amount card. */
export function feeSums(sums: readonly MoneySum[]): MoneySum[] {
  return sums.map((sum) => ({ ...sum, amount: sum.feeAmount ?? "0" }));
}
