"use client";
import type { LucideIcon } from "lucide-react";
import { moneyCard, type MoneySum } from "@/lib/money-cards";
import type { StatTone } from "@/components/ui/stat-tile";
import { ListStats } from "./list-stats";

/** One money card: what it sums (from the BFF, per currency) and what a row is called. */
export interface MoneyCardItem {
  icon: LucideIcon;
  label: string;
  sums: readonly MoneySum[];
  /** The rows it adds up, in the plural: "payments", "pushes". */
  noun: string;
  tone?: StatTone;
  /** Overrides the generated note, e.g. a caveat about what isn't summed. */
  note?: string;
}

/**
 * Money cards above a list (contract → Lists → Money cards): the BFF's sums over the filtered
 * list, shown exactly in the currency most rows are in, with what they add up.
 */
export function MoneyCards({
  items,
  filtered,
}: {
  items: readonly MoneyCardItem[];
  /** Whether any filter is on, so each card can say it follows them. */
  filtered: boolean;
}) {
  return (
    <section aria-label="Money for this list">
      <ListStats
        items={items.map(({ icon, label, sums, noun, tone, note }) => {
          const card = moneyCard(sums, noun, filtered);
          return { icon, label, tone, value: card.value, note: note ?? card.note };
        })}
      />
    </section>
  );
}
