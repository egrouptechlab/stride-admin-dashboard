"use client";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const tray = "inline-flex gap-1 rounded-xl border border-psp-line bg-psp-canvas p-1.5";
const pill =
  "flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] px-4 py-2 text-body transition-colors focus-visible:outline-2 focus-visible:outline-primary";
const chosen =
  "bg-white font-semibold text-psp-accent-strong shadow-[inset_0_-2px_0_var(--psp-accent),0_1px_2px_rgba(34,28,24,.08),0_2px_8px_-2px_rgba(34,28,24,.12)]";
const idle = "font-medium text-psp-body hover:text-psp-ink";

/* The dashboards' look: a slim white capsule on the mist, the chosen option a solid signal-blue
   pill with white text, the others quiet until hovered. */
const capsule =
  "inline-flex items-center gap-0.5 rounded-full border border-psp-paper-line bg-white p-1 shadow-[0_1px_2px_rgb(26_29_46/0.05)]";
const capsulePill =
  "flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-note transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-psp-signal";
const capsuleChosen =
  "bg-psp-signal font-semibold text-white shadow-[0_4px_12px_-4px_rgb(53_99_233/0.6)]";
const capsuleIdle = "font-medium text-psp-body hover:bg-psp-pastel-sky hover:text-psp-ink";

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
  look = "tray",
}: {
  /** Names the group for assistive technology, e.g. "Profession". */
  label: string;
  options: readonly SegmentOption[];
  value: string;
  onChange: (value: string) => void;
  /** `capsule` on dashboards; `tray` everywhere else. */
  look?: "tray" | "capsule";
}) {
  const capsuled = look === "capsule";
  return (
    <div className="max-w-full overflow-x-auto">
      <div role="group" aria-label={label} className={capsuled ? capsule : tray}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={
                capsuled
                  ? cn(capsulePill, active ? capsuleChosen : capsuleIdle)
                  : cn(pill, active ? chosen : idle)
              }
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
                    "rounded-full px-1.5 text-caption tabular-nums",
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
