import { titleCase } from "@/lib/format";

const show = (value: unknown) =>
  value === null || value === undefined
    ? "—"
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);

/**
 * What an audit row changed, field by field: before → after (a value that didn't change shows once).
 * Values are shown as stored, already masked by the BFF; text only, never markup.
 */
export function ChangeList({
  before,
  after,
}: {
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}) {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  if (!keys.length) return null;
  return (
    <dl className="mt-2 grid grid-cols-[minmax(110px,max-content)_1fr] gap-x-3 gap-y-1 text-[12.5px]">
      {keys.map((key) => (
        <div key={key} className="contents">
          <dt className="text-psp-muted">{titleCase(key)}</dt>
          <dd className="min-w-0 break-words font-mono text-psp-ink-soft">
            {before && key in before && show(before[key]) !== show(after?.[key]) && (
              <>
                <span className="text-psp-faint line-through">{show(before[key])}</span>
                {" → "}
              </>
            )}
            {after && key in after ? show(after[key]) : "—"}
          </dd>
        </div>
      ))}
    </dl>
  );
}
