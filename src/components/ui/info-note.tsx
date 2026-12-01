import type { ReactNode } from "react";
import { Info } from "lucide-react";

/**
 * An explanation kept out of the way: a small "ⓘ label" that opens the text in place. Native
 * `<details>`, so it works by keyboard and screen reader with no script.
 */
export function InfoNote({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group text-note text-psp-muted">
      <summary className="inline-flex min-h-8 pointer-coarse:min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-md font-medium text-psp-body hover:text-primary focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <Info size={14} aria-hidden="true" />
        {label}
      </summary>
      <p className="mt-1 max-w-3xl">{children}</p>
    </details>
  );
}
