import { cn } from "@/lib/utils";

/*
 * Loading placeholders shaped like what is coming: figure cards, a toolbar, a table with its
 * columns, a record's summary card and panels. Warm stone on white cards, a slow breathe (off
 * for reduced motion), and a 300ms fade-in so a quick page never flashes. Every piece is hidden
 * from assistive tech; `PageSkeleton` and `TableSkeleton` carry the one "Loading…" status.
 */

/** One placeholder block. Size it with classes. */
export function Bone({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("block rounded-md skeleton-bone", className)} />;
}

/** Widths for a row's cells, so rows read as columns rather than stripes. */
const CELLS = ["w-28", "w-20", "w-36", "w-16", "w-24", "w-14"] as const;
/** Each row trims a little differently, as real text does. */
const TRIM = ["", "w-3/4", "w-5/6", "w-2/3", "", "w-4/5", "w-3/5", "w-5/6"] as const;

/** Rows of cells under a header row, for inside a table's card. */
export function TableRows({ rows = 6, columns = 6 }: { rows?: number; columns?: number }) {
  const cells = CELLS.slice(0, columns);
  return (
    <div aria-hidden="true" className="flex flex-col">
      <div className="flex items-center gap-6 border-b border-psp-paper-line px-5 py-3">
        {cells.map((width, index) => (
          <Bone key={index} className={cn("h-3", width, index === 0 && "w-32")} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          className="flex items-center gap-6 border-b border-psp-divider px-5 py-4 last:border-0"
        >
          {cells.map((width, index) => (
            <span key={index} className={cn("block", width, index === 0 && "w-32")}>
              <Bone className={cn("h-3.5", TRIM[(row + index) % TRIM.length] || "w-full")} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/** The in-table loading state: rows with the one status line. */
export function TableSkeleton({
  rows = 6,
  label = "Loading records",
}: {
  rows?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-live="polite" className="skeleton-appear">
      <span className="sr-only">{label}</span>
      <TableRows rows={rows} />
    </div>
  );
}

/** A page heading: the section eyebrow and the title. */
export function HeadingSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2.5">
      <Bone className="h-3 w-24" />
      <Bone className="h-6 w-60" />
    </div>
  );
}

/** A row of figure cards: icon tile, label and value, as PeriodStatement draws them. */
export function FiguresSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex flex-col gap-3.5 rounded-xl surface-paper px-5 py-5">
          <div className="flex items-center gap-2.5">
            <Bone className="size-8 rounded-lg" />
            <Bone className="h-3 w-24" />
          </div>
          <Bone className="h-6 w-28" />
        </div>
      ))}
    </div>
  );
}

/** The toolbar row: search, a filter or two, and the main action on the right. */
export function ToolbarSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-wrap items-center gap-2">
      <Bone className="h-11 w-72 rounded-[10px]" />
      <Bone className="h-11 w-40 rounded-[10px]" />
      <Bone className="ml-auto h-11 w-32 rounded-[10px]" />
    </div>
  );
}

/** The shape a page loads into: heading, figure cards, toolbar and the table. */
export function PageSkeleton({ label = "Loading the page" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-4 skeleton-appear">
      <span className="sr-only">{label}</span>
      <HeadingSkeleton />
      <FiguresSkeleton />
      <ToolbarSkeleton />
      <div aria-hidden="true" className="overflow-hidden rounded-xl surface-paper">
        <TableRows />
      </div>
    </div>
  );
}

/** A record's summary card: kind and reference, the amount, then a row of facts. */
export function HeadlineSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4 rounded-xl surface-paper px-6 py-5">
      <Bone className="h-3 w-40" />
      <Bone className="h-8 w-48" />
      <div className="grid grid-cols-2 gap-4 border-t border-psp-divider pt-4 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex flex-col gap-2">
            <Bone className="h-3 w-16" />
            <Bone className="h-4 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A panel of label and value pairs, as a record's "All fields" panel draws them. */
function PanelSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4 rounded-xl surface-paper px-6 py-5">
      <Bone className="h-4 w-28" />
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center justify-between gap-6">
          <Bone className="h-3 w-24" />
          <Bone className={cn("h-3.5", TRIM[index % TRIM.length] ? "w-40" : "w-32")} />
        </div>
      ))}
    </div>
  );
}

/** The shape a record page loads into: heading, summary card, then two panels. */
export function RecordSkeleton({ label = "Loading the record" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-5 skeleton-appear">
      <span className="sr-only">{label}</span>
      <HeadingSkeleton />
      <HeadlineSkeleton />
      <div className="grid gap-5 xl:grid-cols-2">
        <PanelSkeleton />
        <PanelSkeleton rows={4} />
      </div>
    </div>
  );
}
