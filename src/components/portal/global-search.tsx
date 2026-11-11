"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { searchAction } from "@/features/search/actions";
import {
  DETECTED_LABELS,
  RESULT_GROUPS,
  type SearchOutcome,
  type SearchResultView,
} from "@/features/search/model";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { usePopover } from "./use-popover";

type State =
  | { phase: "idle" }
  | { phase: "searching" }
  | { phase: "done"; outcome: SearchOutcome; message: string }
  | { phase: "error"; message: string };

/**
 * One search box on every page (spec X-03). It asks through a Server Action, so what was typed
 * (possibly a phone number) never appears in a URL, the history or an access log. The panel says
 * what the input was read as and lists the results the user may view, grouped by kind.
 */
export function GlobalSearch() {
  const [text, setText] = useState("");
  const [state, setState] = useState<State>({ phase: "idle" });
  const { ref, open, toggle, close } = usePopover();
  const input = useRef<HTMLInputElement>(null);
  const panelId = useId();

  // "/" focuses the search from anywhere, unless the user is typing in a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "/" || target?.closest("input, textarea, select, [contenteditable]"))
        return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  async function run() {
    if (!text.trim()) return;
    if (!open) toggle();
    setState({ phase: "searching" });
    try {
      const reply = await searchAction(text);
      setState(
        reply.success && reply.data
          ? { phase: "done", outcome: reply.data, message: reply.message }
          : { phase: "error", message: reply.message }
      );
    } catch {
      setState({ phase: "error", message: "Search is unavailable. Please try again." });
    }
  }

  return (
    <div
      ref={ref}
      role="search"
      className="relative order-last w-full lg:order-none lg:w-[min(440px,36vw)]"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
        className="flex h-11 items-center gap-2 rounded-[10px] border border-psp-line-strong bg-white px-3 focus-within:border-primary"
      >
        <Search size={18} aria-hidden="true" className="shrink-0 text-psp-faint" />
        <input
          ref={input}
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={100}
          autoComplete="off"
          spellCheck={false}
          aria-label="Search merchants, references, receipts, phone numbers and ids"
          aria-controls={open ? panelId : undefined}
          placeholder="Search merchant, reference, receipt, phone or id"
          className="min-w-0 flex-1 bg-transparent text-[14px] text-psp-ink outline-none placeholder:text-psp-faint [&::-webkit-search-cancel-button]:hidden"
        />
        {text && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setText("");
              setState({ phase: "idle" });
              close();
              input.current?.focus();
            }}
            className="flex size-7 items-center justify-center rounded-md text-psp-faint hover:bg-psp-canvas hover:text-psp-ink-soft"
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
        <kbd className="hidden rounded border border-psp-line px-1.5 text-[11px] text-psp-faint xl:inline">
          /
        </kbd>
      </form>
      {open && state.phase !== "idle" && (
        <div
          id={panelId}
          role="region"
          aria-label="Search results"
          aria-live="polite"
          className="absolute left-0 right-0 top-[50px] z-30 max-h-[min(70vh,560px)] overflow-y-auto rounded-[14px] border border-psp-line bg-white p-2 shadow-[0_16px_40px_-12px_rgba(20,26,58,.28)]"
        >
          <SearchPanel state={state} onPick={close} />
        </div>
      )}
    </div>
  );
}

function SearchPanel({ state, onPick }: { state: State; onPick: () => void }) {
  if (state.phase === "searching")
    return <p className="px-3 py-4 text-sm text-psp-muted">Searching…</p>;
  if (state.phase === "error")
    return (
      <p role="alert" className="px-3 py-4 text-sm text-psp-danger">
        {state.message}
      </p>
    );
  if (state.phase !== "done") return null;
  const { outcome } = state;
  if (outcome.invalidReference)
    return (
      <p role="alert" className="px-3 py-4 text-sm text-psp-danger">
        {state.message}
      </p>
    );
  if (!outcome.detected.length)
    return (
      <p className="px-3 py-4 text-sm text-psp-muted">
        Type at least two characters: a merchant, reference code, receipt, phone number or id.
      </p>
    );
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-center gap-1.5 px-2 pt-1 text-[12.5px] text-psp-muted">
        Searched as
        {outcome.detected.map((kind) => (
          <span
            key={kind}
            className="rounded-md bg-psp-neutral-soft px-2 py-0.5 font-semibold text-psp-body"
          >
            {DETECTED_LABELS[kind]}
          </span>
        ))}
      </p>
      {outcome.results.length === 0 ? (
        <p className="px-3 pb-3 text-sm text-psp-body">
          No matches among the records your roles let you view.
        </p>
      ) : (
        RESULT_GROUPS.map((group) => {
          const rows = outcome.results.filter((result) => result.kind === group.kind);
          if (!rows.length) return null;
          return (
            <section key={group.kind} aria-label={group.label}>
              <h3 className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[.12em] text-psp-faint">
                {group.label}
              </h3>
              <ul>
                {rows.map((result) => (
                  <li key={`${result.kind}:${result.id}`}>
                    <ResultRow result={result} onPick={onPick} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}

function ResultRow({ result, onPick }: { result: SearchResultView; onPick: () => void }) {
  const status = result.status ? statusLook({}, result.status) : null;
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate font-mono text-[13.5px] font-semibold text-psp-ink">
          {result.title}
        </span>
        <span className="truncate text-[12.5px] text-psp-body">{result.subtitle}</span>
        {result.occurredAt && (
          <span className="text-[12px] text-psp-faint">{formatDateTime(result.occurredAt)}</span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {result.amount && result.currency && (
          <Money
            amount={result.amount}
            currency={result.currency}
            className="text-[13.5px] font-semibold"
          />
        )}
        {status && <StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
      </span>
    </>
  );
  const frame = "flex items-start gap-3 rounded-[10px] px-2.5 py-2";
  return result.href ? (
    <Link
      href={result.href}
      onClick={onPick}
      className={cn(
        frame,
        "hover:bg-psp-canvas focus-visible:outline-2 focus-visible:outline-primary"
      )}
    >
      {body}
    </Link>
  ) : (
    <div className={frame}>{body}</div>
  );
}
