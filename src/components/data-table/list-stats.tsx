import type { LucideIcon } from "lucide-react";
import { StatTile, type StatTone } from "@/components/ui/stat-tile";

export type { StatTone } from "@/components/ui/stat-tile";

export interface ListStat {
  icon: LucideIcon;
  label: string;
  value: number | string;
  /** What the figure counts; defaults to brand (a total). */
  tone?: StatTone;
  /** Marks the card whose filter the list is showing. */
  active?: boolean;
  /** A short line under the figure: what it adds up, or a caveat. */
  note?: string;
}

/** Summary tiles above a list: the shared `StatTile`, four to a row on wide screens. */
export function ListStats({ items }: { items: readonly ListStat[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {items.map((item) => (
        <StatTile key={item.label} {...item} />
      ))}
    </div>
  );
}
