"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type ReactNode,
} from "react";
import { RefreshCw } from "lucide-react";
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import { ListToolbar } from "@/components/data-table/list-toolbar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ReportReply } from "../actions";
import type { ServiceError } from "../model";

/** A list's refresh button for its toolbar; the icon spins while the list loads. */
export function RefreshAction({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <Button variant="outline" onClick={onClick} disabled={busy}>
      <RefreshCw aria-hidden="true" className={cn(busy && "animate-spin")} />
      Refresh
    </Button>
  );
}

/**
 * A finance list laid out as the Collections and Payouts lists are: the period bar (when the list
 * has days), the figure cards, a notice, the toolbar, then the table on a paper card with its
 * pagination underneath. The table dims while a new page loads.
 */
export function FinanceList({
  label,
  period,
  figures,
  banner,
  tabs,
  toolbar,
  busy,
  table,
  pagination,
}: {
  /** Names the figures and the table for assistive technology. */
  label: string;
  period?: ReactNode;
  figures?: StatementFigure[];
  banner?: ReactNode;
  tabs?: ReactNode;
  toolbar: ComponentProps<typeof ListToolbar>;
  busy: boolean;
  table: ReactNode;
  pagination?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      {period}
      {figures && <PeriodStatement compact label={`${label} figures`} figures={figures} />}
      {banner}
      {tabs}
      <ListToolbar {...toolbar} />
      <section
        aria-label={label}
        aria-busy={busy}
        className={cn(
          "overflow-hidden rounded-xl surface-paper transition-opacity",
          busy && "opacity-60"
        )}
      >
        {table}
        {pagination && <div className="border-t border-psp-divider px-5 py-3">{pagination}</div>}
      </section>
    </div>
  );
}

/**
 * A live list: the server renders the first page; each change of filters or page loads again
 * through `load` (a Server Action). Only the newest load is shown, so a slow answer never
 * replaces a newer one. The last good page stays on screen while a load fails.
 */
export function useReportList<Q extends { page: number }, D>(
  initialQuery: Q,
  initial: D | null,
  initialError: ServiceError | null,
  load: (query: Q) => Promise<ReportReply<D>>
) {
  const [query, setQuery] = useState(initialQuery);
  const [data, setData] = useState(initial);
  const [error, setError] = useState<ServiceError | string | null>(initialError);
  const [pending, startTransition] = useTransition();
  const latest = useRef(0);
  const loader = useRef(load);
  /** The newest query asked for, ahead of the render that shows it. */
  const asked = useRef(initialQuery);

  const fetchPage = useCallback((next: Q) => {
    asked.current = next;
    setQuery(next);
    const ticket = ++latest.current;
    startTransition(async () => {
      const reply = await loader.current(next).catch(() => null);
      if (ticket !== latest.current) return;
      if (reply?.success) {
        setData(reply.data);
        setError(null);
      } else setError(reply ? (reply.error ?? reply.message) : "Could not load. Try again.");
    });
  }, []);

  /** Changes filters and goes back to the first page. */
  const update = (change: Partial<Q>) => fetchPage({ ...asked.current, page: 1, ...change });
  /**
   * Turns the page. Works from the newest query, not the rendered one: a page size change also
   * asks for page 1 in the same breath, and must not be undone by it.
   */
  const toPage = (page: number) => fetchPage({ ...asked.current, page });
  return { query, data, error, pending, load: fetchPage, update, toPage };
}

/** Text typed into a filter, applied once typing pauses. */
export function useTypedFilter(value: string, apply: (value: string) => void, delay = 450) {
  const [draft, setDraft] = useState(value);
  const applied = useRef(value);
  const latestApply = useRef(apply);
  useEffect(() => {
    latestApply.current = apply;
  });
  useEffect(() => {
    if (draft === applied.current) return;
    const timer = setTimeout(() => {
      applied.current = draft;
      latestApply.current(draft.trim());
    }, delay);
    return () => clearTimeout(timer);
  }, [draft, delay]);
  return [draft, setDraft] as const;
}
