import Link from "next/link";
import { ArrowRight, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { splitAttention, type AttentionItem } from "./attention";
import { CARD_SURFACE } from "./chart-card";

/** Each state's card: a tint from the top left, a solid badge with a glow, the figure's ink. */
const LOOK = {
  danger: {
    tint: "from-psp-danger/10",
    badge: "bg-psp-danger text-white shadow-lg shadow-psp-danger/30",
    figure: "text-psp-danger",
    disc: "bg-psp-danger",
    word: "Needs action",
  },
  warning: {
    tint: "from-psp-series-amber/15",
    badge: "bg-psp-series-amber text-white shadow-lg shadow-psp-series-amber/35",
    figure: "text-psp-warning",
    disc: "bg-psp-series-amber",
    word: "Waiting",
  },
  clear: {
    tint: "from-psp-success/5",
    badge: "bg-psp-success-soft text-psp-success",
    figure: "text-psp-muted",
    disc: "bg-psp-success",
    word: "Clear",
  },
} as const;

function AttentionCard({ item }: { item: AttentionItem }) {
  const look = LOOK[item.waiting ? item.tone : "clear"];
  return (
    <li className="min-w-0">
      <Link
        href={item.href}
        className={cn(
          CARD_SURFACE,
          "group relative flex h-full min-w-0 items-center gap-3 overflow-hidden bg-linear-to-br via-white to-white px-4 py-3 transition hover:-translate-y-0.5 hover:border-psp-brand-line focus-visible:outline-2 focus-visible:outline-primary",
          look.tint
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute -right-6 -top-6 size-20 rounded-full opacity-[0.08]",
            look.disc
          )}
        />
        <span
          aria-hidden="true"
          className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", look.badge)}
        >
          <item.icon size={17} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body font-semibold leading-snug text-psp-ink">{item.label}</span>
          <span className="text-note text-psp-body">
            <span className="sr-only">{look.word}. </span>
            {item.detail ??
              (item.waiting ? (
                ""
              ) : (
                <span className="inline-flex items-center gap-1 text-psp-success">
                  <CircleCheck size={12} aria-hidden="true" />
                  Nothing waiting
                </span>
              ))}
          </span>
        </span>
        <span className={cn("figures shrink-0 text-heading font-bold", look.figure)}>
          {item.value}
        </span>
        <ArrowRight
          size={15}
          aria-hidden="true"
          className="shrink-0 text-psp-faint transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
        />
      </Link>
    </li>
  );
}

/**
 * "Needs attention" at the top of a dashboard: a card for each thing the dashboard watches, as it
 * stands now. What is waiting comes first (failures before queues) in red or amber with its
 * figure, how old and why; what is clear follows in a calm green, still one click from its list.
 */
export function AttentionList({ items }: { items: readonly AttentionItem[] }) {
  const { waiting, clear } = splitAttention(items);
  return (
    <section aria-labelledby="attention-heading" className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="attention-heading" className="font-heading text-title font-bold text-psp-ink">
          Needs attention
          <span className="ml-2 text-note font-normal text-psp-muted">
            As it stands now, whatever the period
          </span>
        </h2>
        {waiting.length ? (
          <span className="rounded-full bg-psp-danger-soft px-3 py-0.5 text-note font-semibold text-psp-danger">
            {waiting.length} {waiting.length === 1 ? "thing needs" : "things need"} someone
          </span>
        ) : (
          <span className="flex items-center gap-1.5 rounded-full bg-psp-success-soft px-3 py-0.5 text-note font-semibold text-psp-success">
            <CircleCheck size={14} aria-hidden="true" />
            Nothing needs anyone right now
          </span>
        )}
      </div>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-4">
        {[...waiting, ...clear].map((item) => (
          <AttentionCard key={item.id} item={item} />
        ))}
      </ul>
    </section>
  );
}
