"use client";
import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import { filterOptions } from "./filter-options";

/** A filter select in a list toolbar: a soft filled box with its own placeholder option. */
export const toolbarSelectClass =
  "h-11 min-w-44 rounded-[10px] border border-psp-line bg-psp-canvas px-3 text-[13.5px] text-psp-ink-soft focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-psp-brand-line";

/**
 * A toolbar filter that narrows its choices as the user types, so a long list (merchants,
 * paybills, actions) never needs scrolling. Written like a native select: the empty `<option>`
 * names "nothing chosen", the other `<option>`s are the choices. `onChange` gets the chosen value
 * as a string, "" when cleared, exactly as a native select's would be.
 */
export function FilterSelect({
  label,
  value,
  onChange,
  children,
  className,
}: {
  /** Accessible name, e.g. "Paybill". */
  label: string;
  value: string | number | null | undefined;
  onChange: (value: string) => void;
  children: ReactNode;
  className?: string;
}) {
  const { emptyLabel, options } = filterOptions(children);
  return (
    <SearchableSelect
      compact
      label={label}
      emptyLabel={emptyLabel}
      options={options}
      value={value === undefined || value === null ? "" : value}
      onChange={(chosen) => onChange(chosen ?? "")}
      className={cn("w-52", className)}
      inputClassName={toolbarSelectClass}
    />
  );
}

/**
 * The controls above a list: a compact search box and its filters on the left,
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
  /** Filters: `FilterSelect`s, chips and date ranges. */
  filters?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
        {search && (
          <label className="flex h-11 w-full min-w-0 max-w-[300px] flex-1 basis-full sm:min-w-52 sm:basis-auto items-center gap-2 rounded-[10px] border border-psp-line-strong bg-white px-3.5 focus-within:border-primary focus-within:outline-2 focus-within:outline-psp-brand-line">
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
