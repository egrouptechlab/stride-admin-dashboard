"use client";
import { TableState } from "@/components/data-table/table-state";
export default function PortalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <TableState error="We could not load this page. Please try again." onRetry={retry} />
      {error.digest && (
        // The server log carries the same reference, so support can find the failure.
        <p className="text-caption text-psp-muted">
          Reference: <span className="font-mono select-all">{error.digest}</span>
        </p>
      )}
    </div>
  );
}
