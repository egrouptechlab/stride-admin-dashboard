import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** One thing a dashboard watches as it stands now: a queue, a break, money stuck somewhere. */
export interface AttentionItem {
  id: string;
  /** What it is, as the team says it: "Adjustments to approve". */
  label: string;
  /** The screen where someone deals with it. */
  href: string;
  icon: LucideIcon;
  /** The figure, formatted: a count or an amount. */
  value: ReactNode;
  /** One line under the label: how old, how much, why. */
  detail?: string;
  /** Whether it needs someone now. Items that don't fold into the closing line. */
  waiting: boolean;
  /** Danger for failures and breaks, warning for queues and things getting old. */
  tone: "warning" | "danger";
}

/**
 * What the list shows as rows (waiting, failures before queues, otherwise in the dashboard's
 * order) and what folds into the "nothing else" line.
 */
export function splitAttention(items: readonly AttentionItem[]) {
  const waiting = items.filter((item) => item.waiting);
  return {
    waiting: [
      ...waiting.filter((item) => item.tone === "danger"),
      ...waiting.filter((item) => item.tone !== "danger"),
    ],
    clear: items.filter((item) => !item.waiting),
  };
}

/** The row with the most of something (the first on a tie), or none when no row has any. */
export function topBy<T>(rows: readonly T[], value: (row: T) => number): T | undefined {
  return rows.reduce<T | undefined>(
    (best, row) => (value(row) > (best ? value(best) : 0) ? row : best),
    undefined
  );
}
