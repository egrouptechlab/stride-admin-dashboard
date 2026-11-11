"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/** Long ids keep their start and end, which is what people compare: `0193a2…c41f`. */
function middle(value: string, keep: number): string {
  return value.length <= keep * 2 + 1 ? value : `${value.slice(0, keep)}…${value.slice(-keep)}`;
}

/**
 * An identifier (public id, receipt, reference, entry id): monospace, copyable, shortened in the
 * middle when long, with the full value in its tooltip and accessible name.
 */
export function Identifier({
  value,
  keep = 6,
  className,
}: {
  value: string;
  /** Characters kept at each end before shortening. */
  keep?: number;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <span className={cn("inline-flex items-center gap-1 font-mono text-[13px]", className)}>
      <span title={value}>{middle(value, keep)}</span>
      <button
        type="button"
        aria-label={copied ? `Copied ${value}` : `Copy ${value}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            setCopied(false);
          }
        }}
        className="inline-flex size-6 items-center justify-center rounded-md text-psp-faint hover:bg-psp-canvas hover:text-psp-ink-soft focus-visible:outline-2 focus-visible:outline-ring"
      >
        {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
      </button>
    </span>
  );
}
