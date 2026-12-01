import { StateMessage } from "@/components/ui/state-message";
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
      <StateMessage
        tone="error"
        title={error}
        action={
          onRetry && (
            <Button variant="outline" onClick={onRetry}>
              Try again
            </Button>
          )
        }
      />
    );
  return filtered ? (
    <StateMessage
      tone="filtered"
      title="No matching records"
      body="Try changing or clearing your filters."
    />
  ) : (
    <StateMessage
      title={empty?.title ?? "No records yet"}
      body={empty?.body ?? "Records will appear here when they are added."}
    />
  );
}
