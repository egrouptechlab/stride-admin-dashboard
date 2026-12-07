"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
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

  const fetchPage = useCallback((next: Q) => {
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
  const update = (change: Partial<Q>) => fetchPage({ ...query, page: 1, ...change });
  return { query, data, error, pending, load: fetchPage, update };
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
