import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The one titled panel: a heading row (title, a short note, an optional action) over its content.
 * `flush` drops the body padding for a table that runs edge to edge.
 */
export function Panel({
  title,
  note,
  action,
  error,
  flush = false,
  level = 3,
  children,
}: {
  title: string;
  note?: ReactNode;
  action?: ReactNode;
  /** A problem with the panel's content as a whole, under the title. */
  error?: string;
  flush?: boolean;
  /** The heading level, by where the panel sits in the page's outline. */
  level?: 2 | 3;
  children: ReactNode;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <section
      aria-label={title}
      className="flex flex-col overflow-hidden rounded-xl border border-psp-line surface-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-b border-psp-line/80 bg-white/35 px-5 py-3.5">
        <div className="flex min-w-0 flex-col">
          <Heading className="font-heading text-title font-bold text-psp-ink">{title}</Heading>
          {note && <span className="text-note text-psp-muted">{note}</span>}
          {error && (
            <p role="alert" className="text-note font-semibold text-psp-danger">
              {error}
            </p>
          )}
        </div>
        {action}
      </div>
      <div className={cn("flex flex-col gap-3", flush ? "overflow-x-auto" : "p-5")}>{children}</div>
    </section>
  );
}
