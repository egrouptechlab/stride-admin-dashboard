import type { ReactNode } from "react";
import { CircleAlert, Inbox, SearchX, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const LOOK: Record<"empty" | "filtered" | "error", { icon: LucideIcon; tile: string }> = {
  empty: { icon: Inbox, tile: "bg-psp-pastel-grey text-psp-muted" },
  filtered: { icon: SearchX, tile: "bg-psp-pastel-grey text-psp-muted" },
  error: { icon: CircleAlert, tile: "bg-psp-danger-soft text-psp-danger" },
};

/**
 * Every "nothing here" and "couldn't load" in one shape: an icon, a short title, at most one
 * line under it, and at most one action ("Try again", "Clear filters"). `compact` fits inside a
 * dashboard card; the full size fills an empty table.
 */
export function StateMessage({
  tone = "empty",
  title,
  body,
  action,
  compact = false,
}: {
  tone?: "empty" | "filtered" | "error";
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  const look = LOOK[tone];
  return (
    <div
      // A card's message is quiet; the page's own error banner is the alert.
      role={tone === "error" && !compact ? "alert" : "status"}
      className={cn(
        "flex flex-col items-center text-center",
        compact ? "gap-2 py-6" : "gap-3 px-6 py-12"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex items-center justify-center rounded-full",
          compact ? "size-9" : "size-11",
          look.tile
        )}
      >
        <look.icon size={compact ? 17 : 20} />
      </span>
      <p className={cn("font-semibold text-psp-ink", compact ? "text-body" : "text-title")}>
        {title}
      </p>
      {body && <p className="max-w-md text-note text-psp-muted">{body}</p>}
      {action}
    </div>
  );
}
