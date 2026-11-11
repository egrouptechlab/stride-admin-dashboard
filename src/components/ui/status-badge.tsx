import { cn } from "@/lib/utils";
export type StatusTone = "neutral" | "success" | "warning" | "danger" | "info";
const tones: Record<StatusTone, string> = {
  neutral: "bg-psp-neutral-soft text-psp-body",
  success: "bg-psp-success-soft text-psp-success",
  warning: "bg-psp-warning-soft text-psp-warning",
  danger: "bg-psp-danger-soft text-psp-danger",
  info: "bg-psp-info-soft text-psp-info",
};
export function StatusBadge({
  children,
  tone = "neutral",
  dot = false,
}: {
  children: React.ReactNode;
  tone?: StatusTone;
  /** A leading dot in the badge colour, as on account statuses. */
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12.5px] font-semibold",
        tones[tone]
      )}
    >
      {dot && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
