import { ChevronsRight } from "lucide-react";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: { badge: "size-7 rounded-lg", icon: 16, text: "text-title" },
  md: { badge: "size-9 rounded-xl", icon: 20, text: "text-heading" },
  lg: { badge: "size-11 rounded-xl", icon: 24, text: "text-figure" },
} as const;

/**
 * The Stride Pay logo: a brand-blue badge with a forward stride (an orange rule along its foot,
 * the header stripe's colour) and the wordmark, "Stride" in navy and "Pay" in orange. `markOnly`
 * draws the badge alone, for the collapsed sidebar.
 */
export function BrandMark({
  size = "md",
  markOnly = false,
  className,
}: {
  size?: keyof typeof SIZES;
  markOnly?: boolean;
  className?: string;
}) {
  const look = SIZES[size];
  return (
    <span
      role="img"
      aria-label="Stride Pay"
      className={cn("inline-flex items-center gap-2.5", className)}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex shrink-0 items-center justify-center bg-primary text-white shadow-[inset_0_-3px_0_var(--psp-accent)]",
          look.badge
        )}
      >
        <ChevronsRight size={look.icon} strokeWidth={2.6} />
      </span>
      {!markOnly && (
        <span
          aria-hidden="true"
          className={cn("font-heading font-bold tracking-tight whitespace-nowrap", look.text)}
        >
          <span className="text-psp-navy">Stride</span>{" "}
          <span className="text-psp-accent-strong">Pay</span>
        </span>
      )}
    </span>
  );
}
