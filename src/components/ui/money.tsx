import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

/**
 * An amount as `KES 12,500`: tabular figures so columns line up, never wrapped. `problem` turns a
 * negative amount red where negative means something is wrong (a reconciliation break).
 */
export function Money({
  amount,
  currency,
  problem = false,
  className,
}: {
  amount: string | bigint | number | null | undefined;
  currency: string;
  problem?: boolean;
  className?: string;
}) {
  const text = amount === null || amount === undefined ? "—" : formatMoney(amount, currency);
  return (
    <span
      className={cn(
        "whitespace-nowrap tabular-nums",
        problem && text.startsWith("−") && "font-semibold text-psp-danger",
        className
      )}
    >
      {text}
    </span>
  );
}
