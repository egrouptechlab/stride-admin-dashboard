"use client";
import type { ReactNode } from "react";
import { Search } from "lucide-react";

/** A filter select in a list toolbar: a soft filled box with its own placeholder option. */
export const toolbarSelectClass =
  "h-11 min-w-44 rounded-[10px] border border-psp-line bg-psp-canvas px-3 text-[13.5px] text-psp-ink-soft focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-psp-brand-line";

/**
 * The controls above a list: a wide search box and its filter selects on the left,
 * the list's main action on the right. Filters wrap onto a new line when space runs out.
 */
export function ListToolbar({
  search,
  actions,
  filters,
}: {
  search?: {
    value: string;
    onChange: (value: string) => void;
    label: string;
    placeholder?: string;
  };
  actions?: ReactNode;
  /** Filter selects; style them with `toolbarSelectClass`. */
  filters?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
        {search && (
          <label className="flex h-11 w-full min-w-0 max-w-[460px] flex-1 basis-full sm:min-w-60 sm:basis-auto items-center gap-2 rounded-[10px] border border-psp-line-strong bg-white px-3.5 focus-within:border-primary focus-within:outline-2 focus-within:outline-psp-brand-line">
            <span className="sr-only">{search.label}</span>
            <input
              type="search"
              value={search.value}
              onChange={(event) => search.onChange(event.target.value)}
              placeholder={search.placeholder ?? "Search"}
              className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-psp-faint"
            />
            <Search size={18} aria-hidden="true" className="shrink-0 text-psp-faint" />
          </label>
        )}
        {filters}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
