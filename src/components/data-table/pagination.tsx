"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SearchableSelect } from "@/components/ui/searchable-select";

/** The page sizes a list offers. */
export const PAGE_SIZES = [10, 15, 25, 30, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

const pageButton =
  "flex size-[34px] pointer-coarse:size-11 items-center justify-center rounded-lg border border-psp-field-line bg-white text-psp-ink-soft disabled:opacity-40";

/** Page numbers to show: all of them when few, else the ends and the current page's neighbours. */
function pageList(page: number, pages: number): (number | "gap")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
  const near = [page - 1, page, page + 1].filter((value) => value > 1 && value < pages);
  return [
    1,
    ...(near[0] > 2 ? (["gap"] as const) : []),
    ...near,
    ...(near[near.length - 1] < pages - 1 ? (["gap"] as const) : []),
    pages,
  ];
}

/**
 * Table footer. The split layout puts rows-per-page on the left and "11–20 of 32" with
 * prev/next on the right; the centred layout shows numbered pages with a "25 / page" select.
 */
export function Pagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  hint,
  layout = "split",
}: {
  page: number;
  pageSize: PageSize;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: PageSize) => void;
  /** Short usage note beside the page-size select, e.g. "Click a row to open the record". */
  hint?: string;
  layout?: "split" | "centered";
}) {
  const pages = Math.max(1, Math.ceil(totalItems / pageSize));
  const first = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, totalItems);
  const sizeSelect = (
    <SearchableSelect
      label="Rows per page"
      value={pageSize}
      onChange={(next) => {
        onPageSizeChange(Number(next) as PageSize);
        onPageChange(1);
      }}
      options={PAGE_SIZES.map((size) => ({ value: size, label: `${size} / page` }))}
      emptyLabel="Rows per page"
      required
      className="min-w-10"
      inputClassName="h-[34px] pointer-coarse:h-11 rounded-lg border border-psp-field-line bg-white px-2 text-psp-ink-soft"
    />
  );
  if (layout === "centered")
    return (
      <nav
        aria-label="Pagination"
        className="flex flex-wrap items-center justify-between gap-3 py-3 text-body text-psp-faint"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span aria-live="polite" className="tabular-nums">
            {first}–{last} of {totalItems}
          </span>
          {hint && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-psp-faint">{hint}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="flex size-[34px] pointer-coarse:size-11 items-center justify-center rounded-lg text-psp-ink-soft hover:bg-psp-surface disabled:opacity-35"
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          {pageList(page, pages).map((item, index) =>
            item === "gap" ? (
              <span key={`gap-${index}`} aria-hidden="true" className="px-1">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                aria-label={`Page ${item}`}
                aria-current={item === page ? "page" : undefined}
                onClick={() => onPageChange(item)}
                className={`flex h-[34px] min-w-[34px] pointer-coarse:h-11 pointer-coarse:min-w-11 items-center justify-center rounded-lg border px-2 tabular-nums ${item === page ? "border-psp-accent-line bg-psp-accent-soft font-semibold text-psp-accent-strong" : "border-transparent text-psp-ink-soft hover:bg-psp-surface"}`}
              >
                {item}
              </button>
            )
          )}
          <button
            type="button"
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => onPageChange(page + 1)}
            className="flex size-[34px] pointer-coarse:size-11 items-center justify-center rounded-lg text-psp-ink-soft hover:bg-psp-surface disabled:opacity-35"
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <span className="ml-2">{sizeSelect}</span>
        </div>
      </nav>
    );
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 py-3 text-body text-psp-faint"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex items-center gap-2.5">
          Rows per page
          <SearchableSelect
            label="Rows per page"
            value={pageSize}
            onChange={(next) => {
              onPageSizeChange(Number(next) as PageSize);
              onPageChange(1);
            }}
            options={PAGE_SIZES.map((size) => ({ value: size, label: String(size) }))}
            emptyLabel="Rows per page"
            required
            className="min-w-10"
            inputClassName="h-[34px] pointer-coarse:h-11 rounded-lg border border-psp-field-line bg-white px-2 font-semibold text-psp-ink-soft"
          />
        </label>
        {hint && <span className="text-psp-faint">{hint}</span>}
      </div>
      <div className="flex items-center gap-2.5">
        <span aria-live="polite" className="tabular-nums">
          {first}–{last} of {totalItems}
        </span>
        <button
          type="button"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className={pageButton}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Next page"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
          className={pageButton}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
