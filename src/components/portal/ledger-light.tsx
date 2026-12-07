import Link from "next/link";
import { cn } from "@/lib/utils";
import type { LedgerHealth } from "@/features/finance/service/model";

/**
 * The ledger's status light (spec FIN-03), in the header for every signed-in staff member: green
 * "Books balanced" or red "Ledger break: N". It opens the controls for ledger viewers only.
 */
export function LedgerLight({ health, canOpen }: { health: LedgerHealth; canOpen: boolean }) {
  const text = health.healthy ? "Books balanced" : `Ledger break: ${health.breaks}`;
  const body = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 rounded-full",
          health.healthy ? "bg-psp-success" : "bg-psp-danger"
        )}
      />
      <span className="hidden sm:inline">{text}</span>
    </>
  );
  const className = cn(
    "inline-flex h-8 items-center gap-1.5 rounded-full border bg-white/80 px-2.5 text-caption font-semibold",
    health.healthy
      ? "border-psp-success-line text-psp-ink-soft"
      : "border-psp-danger-line text-psp-danger"
  );
  return canOpen ? (
    <Link href="/finance/controls" className={cn(className, "hover:bg-white")} aria-label={text}>
      {body}
    </Link>
  ) : (
    <span role="status" aria-label={text} className={className}>
      {body}
    </span>
  );
}
