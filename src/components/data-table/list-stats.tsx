import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ListStat {
  icon: LucideIcon;
  label: string;
  value: number | string;
  /** Marks the card whose filter the list is showing. */
  active?: boolean;
}

/** Summary cards above a list: an icon, a short label and its figure. */
export function ListStats({ items }: { items: readonly ListStat[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {items.map(({ icon: Icon, label, value, active }) => (
        <div
          key={label}
          className={cn(
            "flex items-center gap-3 rounded-2xl border px-3.5 py-3 sm:gap-4 sm:px-5 sm:py-4",
            active ? "border-[#F0CDBB] bg-creaw-orange-soft" : "border-creaw-line bg-white"
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "hidden size-11 shrink-0 items-center justify-center rounded-full sm:flex",
              active ? "bg-white text-primary" : "bg-creaw-orange-soft text-primary"
            )}
          >
            <Icon size={20} />
          </span>
          <div className="flex min-w-0 flex-col">
            <p className="truncate text-[13px] text-creaw-body">{label}</p>
            <strong className="font-heading text-[24px] font-bold leading-tight tabular-nums text-creaw-ink">
              {value}
            </strong>
          </div>
        </div>
      ))}
    </div>
  );
}
