import { Button } from "@/components/ui/button";

/** An empty list's own words. */
export interface TableEmpty {
  title: string;
  body?: string;
}

export function TableState({
  loading,
  error,
  filtered,
  onRetry,
  empty,
}: {
  loading?: boolean;
  error?: string;
  filtered?: boolean;
  onRetry?: () => void;
  /** What an empty, unfiltered list means here, e.g. "No services" / "Add one before…". */
  empty?: TableEmpty;
}) {
  if (loading)
    return (
      <div role="status" aria-live="polite" className="space-y-4 p-8">
        <span className="sr-only">Loading records</span>
        {[1, 2, 3, 4].map((row) => (
          <div key={row} aria-hidden="true" className="h-9 animate-pulse rounded bg-muted" />
        ))}
      </div>
    );
  if (error)
    return (
      <div role="alert" className="space-y-3 p-10 text-center">
        <p>{error}</p>
        {onRetry && (
          <Button variant="outline" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    );
  return (
    <div role="status" className="p-12 text-center">
      <h3 className="font-heading text-heading font-semibold">
        {filtered ? "No matching records" : (empty?.title ?? "No records yet")}
      </h3>
      <p className="mt-2 text-body text-muted-foreground">
        {filtered
          ? "Try changing or clearing your filters."
          : (empty?.body ?? "Records will appear here when they are added.")}
      </p>
    </div>
  );
}
