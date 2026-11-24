"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { searchAction } from "@/features/search/actions";
import {
  DETECTED_LABELS,
  RESULT_GROUPS,
  type SearchOutcome,
  type SearchResultView,
} from "@/features/search/model";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBand, DialogContent, DialogDescription } from "@/components/ui/dialog";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";

type State =
  | { phase: "idle" }
  | { phase: "searching" }
  | { phase: "done"; outcome: SearchOutcome; message: string }
  | { phase: "error"; message: string };

/**
 * Global search on every page (spec X-03): a search icon in the header (or "/" anywhere) opens a
 * dialog. It asks through a Server Action, so what was typed (possibly a phone number) never
 * appears in a URL, the history or an access log. Results say what the input was read as and list
 * what the user may view, grouped by kind.
 */
export function HeaderSearch() {
  const [open, setOpen] = useState(false);

  // "/" opens search from anywhere, unless the user is typing in a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "/" || target?.closest("input, textarea, select, [contenteditable]"))
        return;
      event.preventDefault();
      setOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <Button
        variant="outline"
        size="icon"
        aria-label="Search (press /)"
        title="Search (press /)"
        onClick={() => setOpen(true)}
        className="border-psp-line-strong bg-white"
      >
        <Search aria-hidden="true" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[12vh] flex max-h-[76vh] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-[640px]">
          <DialogBand title="Search" icon={Search} />
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-white p-5">
            <DialogDescription>
              A merchant, reference code, provider receipt, phone number, payout or request id, or
              ledger entry (LE-…).
            </DialogDescription>
            {open && <SearchBox onPick={() => setOpen(false)} />}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The search engine: mounted per open, so each search starts empty. */
function SearchBox({ onPick }: { onPick: () => void }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<State>({ phase: "idle" });
  const input = useRef<HTMLInputElement>(null);

  async function run() {
    if (!text.trim()) return;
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
    <div role="search" className="flex min-h-0 flex-col gap-2">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
        className="flex h-12 items-center gap-2.5 rounded-[12px] border border-psp-line-strong bg-white px-3.5 focus-within:border-primary"
      >
        <Search size={19} aria-hidden="true" className="shrink-0 text-primary" />
        <input
          ref={input}
          // The dialog just opened on purpose, so typing should start here.
          autoFocus
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={100}
          autoComplete="off"
          spellCheck={false}
          aria-label="Search merchants, references, receipts, phone numbers and ids"
          placeholder="Search merchant, reference, receipt, phone or id"
          className="min-w-0 flex-1 bg-transparent text-title text-psp-ink outline-none placeholder:text-psp-faint [&::-webkit-search-cancel-button]:hidden"
        />
        {text && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setText("");
              setState({ phase: "idle" });
              input.current?.focus();
            }}
            className="flex size-8 items-center justify-center rounded-md text-psp-faint hover:bg-psp-canvas hover:text-psp-ink-soft"
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
        <Button type="submit" size="sm" disabled={!text.trim() || state.phase === "searching"}>
          Search
        </Button>
      </form>
      <div
        role="region"
        aria-label="Search results"
        aria-live="polite"
        className={cn("min-h-0 overflow-y-auto", state.phase !== "idle" && "-mx-2 px-0.5")}
      >
        {state.phase === "idle" ? (
          <p className="px-1 py-2 text-note text-psp-muted">
            Press Enter to search. Results show only what your roles let you view.
          </p>
        ) : (
          <SearchPanel state={state} onPick={onPick} />
        )}
      </div>
    </div>
  );
}

function SearchPanel({ state, onPick }: { state: State; onPick: () => void }) {
  if (state.phase === "searching")
    return <p className="px-3 py-4 text-body text-psp-muted">Searching…</p>;
  if (state.phase === "error")
    return (
      <p role="alert" className="px-3 py-4 text-body text-psp-danger">
        {state.message}
      </p>
    );
  if (state.phase !== "done") return null;
  const { outcome } = state;
  if (outcome.invalidReference)
    return (
      <p role="alert" className="px-3 py-4 text-body text-psp-danger">
        {state.message}
      </p>
    );
  if (!outcome.detected.length)
    return (
      <p className="px-3 py-4 text-body text-psp-muted">
        Type at least two characters: a merchant, reference code, receipt, phone number or id.
      </p>
    );
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-center gap-1.5 px-2 pt-1 text-note text-psp-muted">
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
        <p className="px-3 pb-3 text-body text-psp-body">
          No matches among the records your roles let you view.
        </p>
      ) : (
        RESULT_GROUPS.map((group) => {
          const rows = outcome.results.filter((result) => result.kind === group.kind);
          if (!rows.length) return null;
          return (
            <section key={group.kind} aria-label={group.label}>
              <h3 className="px-2 pb-1 pt-2 text-caption font-semibold uppercase tracking-[.12em] text-psp-faint">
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
        <span className="truncate font-mono text-body font-semibold text-psp-ink">
          {result.title}
        </span>
        <span className="truncate text-note text-psp-body">{result.subtitle}</span>
        {result.occurredAt && (
          <span className="text-caption text-psp-faint">{formatDateTime(result.occurredAt)}</span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {result.amount && result.currency && (
          <Money
            amount={result.amount}
            currency={result.currency}
            className="text-body font-semibold"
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
