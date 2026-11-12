"use client";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const tray = "inline-flex gap-1 rounded-[14px] border border-psp-line bg-psp-canvas p-1.5";
const pill =
  "flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] px-4 py-2 text-[14px] transition-colors focus-visible:outline-2 focus-visible:outline-primary";
const chosen =
  "bg-white font-semibold text-psp-accent-strong shadow-[inset_0_-2px_0_var(--psp-accent),0_1px_2px_rgba(34,28,24,.08),0_2px_8px_-2px_rgba(34,28,24,.12)]";
const idle = "font-medium text-psp-body hover:text-psp-ink";

export interface SegmentOption {
  value: string;
  label: string;
  /** How many rows the option would show, shown after the label. */
  count?: number;
  /** A colour dot before the label, e.g. a status tone's colour. */
  dot?: string;
}

/**
 * A row of mutually exclusive filter options in a soft tray, the chosen one lifted onto a
 * white pill. Scrolls sideways on narrow screens rather than wrapping.
 */
export function SegmentedFilter({
  label,
  options,
  value,
  onChange,
}: {
  /** Names the group for assistive technology, e.g. "Profession". */
  label: string;
  options: readonly SegmentOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="max-w-full overflow-x-auto">
      <div role="group" aria-label={label} className={tray}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={cn(pill, active ? chosen : idle)}
            >
              {option.dot && (
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full"
                  style={{ backgroundColor: option.dot }}
                />
              )}
              {option.label}
              {option.count !== undefined && (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[12px] tabular-nums",
                    active
                      ? "bg-psp-accent-soft text-psp-accent-strong"
                      : "bg-white/70 text-psp-faint"
                  )}
                >
                  {option.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The segmented tray as page navigation: each option is a link, the current page lifted. */
export function SegmentedNav({
  label,
  items,
}: {
  label: string;
  items: readonly { href: string; label: string; icon?: LucideIcon; current: boolean }[];
}) {
  return (
    <nav aria-label={label} className="max-w-full overflow-x-auto">
      <div className={tray}>
        {items.map(({ href, label: text, icon: Icon, current }) => (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={cn(pill, "px-3.5", current ? chosen : idle)}
          >
            {Icon && (
              <Icon aria-hidden="true" size={16} className={current ? "" : "text-psp-faint"} />
            )}
            {text}
          </Link>
        ))}
      </div>
    </nav>
  );
}
