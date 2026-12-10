"use client";
import { useId, useState, type ReactNode } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import { filterOptions } from "./filter-options";

/** A filter select in a list toolbar: a soft filled box with its own placeholder option. */
export const toolbarSelectClass =
  "h-11 min-w-44 rounded-[10px] border border-psp-field-line bg-psp-canvas px-3 text-body text-psp-ink-soft focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-psp-brand-line";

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
      showLabel
      label={label}
      emptyLabel={emptyLabel}
      options={options}
      value={value === undefined || value === null ? "" : value}
      onChange={(chosen) => onChange(chosen ?? "")}
      className={cn("w-56 max-w-full", className)}
      inputClassName={toolbarSelectClass}
    />
  );
}

/**
 * A free-text filter in a list toolbar (a code, a number). Once something is typed, the field's
 * name shows before it ("Paybill: 400200"), so the value never stands alone.
 */
export function ToolbarInput({
  label,
  value,
  onChange,
  placeholder,
  inputMode,
  maxLength,
  mono = false,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputMode?: "numeric" | "tel" | "text";
  maxLength?: number;
  /** Codes and identifiers: monospace, capitals. */
  mono?: boolean;
  className?: string;
}) {
  return (
    <label
      className={cn(
        toolbarSelectClass,
        "flex min-w-0 items-center gap-1.5 focus-within:border-primary focus-within:outline-2 focus-within:outline-psp-brand-line",
        className
      )}
    >
      <span className={cn("shrink-0 text-note font-medium text-psp-muted", !value && "sr-only")}>
        {label}:
      </span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder ?? label}
        inputMode={inputMode}
        maxLength={maxLength}
        className={cn(
          "h-full min-w-0 flex-1 bg-transparent font-semibold text-psp-ink outline-none placeholder:font-normal placeholder:text-psp-ink-soft",
          mono && "font-mono uppercase"
        )}
      />
    </label>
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
  advancedFilters,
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
  advancedFilters?: { content: ReactNode; active: string[] };
}) {
  const [expanded, setExpanded] = useState(false);
  const advancedId = useId();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 basis-full flex-wrap items-center gap-3 sm:basis-auto">
          {search && (
            <label className="flex h-11 w-full min-w-0 max-w-[260px] flex-1 basis-full sm:min-w-52 sm:basis-auto items-center gap-2 rounded-[10px] border border-psp-field-line bg-white px-3.5 focus-within:border-primary focus-within:outline-2 focus-within:outline-psp-brand-line">
              <span className="sr-only">{search.label}</span>
              <input
                type="search"
                value={search.value}
                onChange={(event) => search.onChange(event.target.value)}
                placeholder={search.placeholder ?? "Search"}
                className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-psp-faint"
              />
              <Search size={18} aria-hidden="true" className="shrink-0 text-psp-faint" />
            </label>
          )}
          {filters}
          {advancedFilters && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={advancedId}
              onClick={() => setExpanded(!expanded)}
              className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-[10px] border border-psp-field-line bg-white px-3.5 text-body font-medium text-psp-ink-soft hover:bg-psp-surface focus-visible:outline-2 focus-visible:outline-primary"
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
              More filters
              {advancedFilters.active.length > 0 && ` (${advancedFilters.active.length})`}
            </button>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
      {advancedFilters && (
        <>
          {advancedFilters.active.length > 0 && (
            <p className="text-note text-psp-muted">
              Active advanced filters: {advancedFilters.active.join(", ")}
            </p>
          )}
          <div id={advancedId} hidden={!expanded}>
            <div className="flex flex-wrap items-center gap-3">{advancedFilters.content}</div>
          </div>
        </>
      )}
    </div>
  );
}
