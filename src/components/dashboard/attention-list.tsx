import Link from "next/link";
import { ArrowRight, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { splitAttention, type AttentionItem } from "./attention";
import { SectionTitle } from "./dashboard-parts";
import { CARD_SURFACE } from "./surface";

/** Each state's card: paper white, a round badge in the state's colour, the figure's ink. */
const LOOK = {
  danger: {
    badge: "bg-psp-danger text-white",
    figure: "text-psp-danger",
    word: "Needs action",
  },
  warning: {
    badge: "bg-psp-series-amber text-white",
    figure: "text-psp-warning",
    word: "Waiting",
  },
  clear: {
    badge: "bg-psp-success-soft text-psp-success",
    figure: "text-psp-muted",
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
          "group relative flex h-full min-w-0 items-center gap-3 overflow-hidden px-4 py-3 transition hover:-translate-y-0.5 hover:border-psp-brand-line focus-visible:outline-2 focus-visible:outline-primary"
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-full",
            look.badge
          )}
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
    <section aria-labelledby="attention-heading" className="flex flex-col gap-3.5">
      <SectionTitle
        id="attention-heading"
        title="Needs attention"
        aside={
          waiting.length ? (
            <span className="rounded-full bg-psp-danger-soft px-3 py-0.5 text-note font-semibold text-psp-danger">
              {waiting.length} waiting
            </span>
          ) : (
            <span className="flex items-center gap-1.5 rounded-full bg-psp-success-soft px-3 py-0.5 text-note font-semibold text-psp-success">
              <CircleCheck size={14} aria-hidden="true" />
              All clear
            </span>
          )
        }
      />
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-4">
        {[...waiting, ...clear].map((item) => (
          <AttentionCard key={item.id} item={item} />
        ))}
      </ul>
    </section>
  );
}
