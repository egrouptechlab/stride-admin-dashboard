import { Lock } from "lucide-react";

/**
 * A phone, account or destination number as the service masked it (`••••• 4821`). There is no
 * reveal: PSP screens never show the full number (spec X-04).
 */
export function MaskedValue({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-psp-faint">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[13px] tabular-nums">
      <Lock size={12} aria-hidden="true" className="shrink-0 text-psp-faint" />
      <span title="Masked for privacy">{value}</span>
      <span className="sr-only">(masked for privacy)</span>
    </span>
  );
}
