import { formatDateTime } from "@/lib/time";
import { actorLabel, type AuditEntryView } from "../model";
import { ChangeList } from "./change-list";

/** Pretty-printed JSON for one side of a change; values are stored already masked. */
const formatted = (values: Record<string, unknown> | null) =>
  values && Object.keys(values).length ? JSON.stringify(values, null, 2) : null;

function Payload({ label, values }: { label: string; values: Record<string, unknown> | null }) {
  const text = formatted(values);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-caption font-bold uppercase tracking-widest text-psp-faint">
        {label}
      </span>
      <pre
        tabIndex={0}
        aria-label={`${label} values`}
        className="max-h-52 min-h-[60px] overflow-auto whitespace-pre-wrap break-words rounded-[10px] border border-psp-line bg-psp-ink p-3 font-mono text-note leading-normal text-white"
      >
        {text ?? "Nothing recorded"}
      </pre>
    </div>
  );
}

/**
 * The opened view of one audit entry: where it came from, what changed field by field, then the
 * stored before and after payloads as they are.
 */
export function AuditEntryDetail({
  entry,
  compact = false,
}: {
  entry: AuditEntryView;
  /** Inside a History card, which already names who, when and what: payloads only. */
  compact?: boolean;
}) {
  const source = [
    entry.actorType === "API_CLIENT" ? "API client" : null,
    entry.channel,
    entry.ipAddress,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className={compact ? undefined : "px-2 pb-3"}>
      {!compact && (
        <p className="font-mono text-note text-psp-muted">
          #{entry.id} · {actorLabel(entry)} · {formatDateTime(entry.createdAt)}
          {source ? ` · ${source}` : ""}
        </p>
      )}
      <ChangeList before={entry.oldValues} after={entry.newValues} />
      <div className="mt-3 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
        <Payload label="Before" values={entry.oldValues} />
        <Payload label="After" values={entry.newValues} />
      </div>
    </div>
  );
}
