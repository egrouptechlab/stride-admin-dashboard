import type { LucideIcon } from "lucide-react";
import type { StatusTone } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";

/** A tile's shade: brand for totals, a status tone when the figure counts records in that state. */
export type StatTone = StatusTone | "brand";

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

/** Card wash (soft tone fading to white) and the icon disc's ink and ring, per tone. */
export const STAT_TONES: Record<StatTone, { card: string; icon: string }> = {
  brand: {
    card: "from-psp-brand-soft",
    icon: "text-psp-brand ring-psp-brand-line",
  },
  info: {
    card: "from-psp-info-soft",
    icon: "text-psp-info ring-psp-info-line",
  },
  success: {
    card: "from-psp-success-soft",
    icon: "text-psp-success ring-psp-success-line",
  },
  warning: {
    card: "from-psp-warning-soft",
    icon: "text-psp-warning ring-psp-warning-line",
  },
  danger: {
    card: "from-psp-danger-soft",
    icon: "text-psp-danger ring-psp-danger-line",
  },
  neutral: {
    card: "from-psp-neutral-soft",
    icon: "text-psp-body ring-psp-line-strong",
  },
};

/** Summary cards above a list: an icon, a short label and its figure, shaded by what it counts. */
export function ListStats({ items }: { items: readonly ListStat[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {items.map(({ icon: Icon, label, value, tone = "brand", active, note }) => (
        <div
          key={label}
          className={cn(
            "card-shade flex items-center gap-3 rounded-2xl border bg-linear-to-br to-white to-75% px-3.5 py-3 sm:gap-4 sm:px-5 sm:py-4",
            STAT_TONES[tone].card,
            active ? "border-primary ring-1 ring-primary" : "border-psp-line"
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "hidden size-11 shrink-0 items-center justify-center rounded-full bg-white ring-1 sm:flex",
              STAT_TONES[tone].icon
            )}
          >
            <Icon size={20} />
          </span>
          <div className="flex min-w-0 flex-col">
            <p className="truncate text-[13px] text-psp-body">{label}</p>
            <strong className="font-heading text-[24px] font-bold leading-tight tabular-nums text-psp-ink">
              {value}
            </strong>
            {note && <p className="truncate text-[12px] text-psp-muted">{note}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}
