import Link from "next/link";
import { ChevronRight, CircleCheck } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/utils";
import { splitAttention, type AttentionItem } from "./attention";

const TONE = { warning: "text-psp-warning", danger: "text-psp-danger" } as const;

/**
 * "Needs attention" at the top of a dashboard: a row for each thing waiting for someone, with its
 * figure and how old it is, opening the screen that deals with it. Anything clear folds into one
 * line underneath, still linked, so the list never shows a wall of zeros.
 */
export function AttentionList({ items }: { items: readonly AttentionItem[] }) {
  const { waiting, clear } = splitAttention(items);
  return (
    <Panel level={2} title="Needs attention" note="As it stands now, whatever the period" flush>
      {waiting.length ? (
        <ul>
          {waiting.map((item) => (
            <li key={item.id} className="border-b border-psp-divider last:border-b-0">
              <Link
                href={item.href}
                className="group flex items-center gap-3 px-5 py-3 hover:bg-psp-surface focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
              >
                <item.icon
                  size={18}
                  aria-hidden="true"
                  className={cn("shrink-0", TONE[item.tone])}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body font-semibold text-psp-ink">{item.label}</span>
                  {item.detail && <span className="text-note text-psp-body">{item.detail}</span>}
                </span>
                <span className={cn("figures text-heading font-bold", TONE[item.tone])}>
                  {item.value}
                </span>
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="shrink-0 text-psp-faint group-hover:text-primary"
                />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 px-5 py-4 text-body font-semibold text-psp-success">
          <CircleCheck size={18} aria-hidden="true" />
          Nothing needs anyone right now.
        </p>
      )}
      {clear.length > 0 && (
        <p className="border-t border-psp-divider bg-psp-surface px-5 py-2.5 text-note text-psp-muted">
          {waiting.length ? "Nothing waiting in " : "Checked: "}
          {clear.map((item, index) => (
            <span key={item.id}>
              {index > 0 && (index === clear.length - 1 ? " and " : ", ")}
              <Link href={item.href} className="text-psp-body underline-offset-2 hover:underline">
                {item.label.charAt(0).toLowerCase() + item.label.slice(1)}
              </Link>
            </span>
          ))}
          .
        </p>
      )}
    </Panel>
  );
}
