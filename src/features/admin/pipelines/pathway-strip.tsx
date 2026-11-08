import { Fragment } from "react";
import type { StageView } from "../api";

/**
 * The pathway at a glance: each stage as a numbered step joined to the next, optional ones
 * outlined with a dashed border. Scrolls sideways when the pathway is long.
 */
export function PathwayStrip({
  stages,
  accent,
  tint,
  onOpen,
}: {
  stages: StageView[];
  accent: string;
  tint: string;
  onOpen: (stage: StageView) => void;
}) {
  if (!stages.length) return null;
  return (
    <section
      aria-label="Pathway at a glance"
      className="overflow-x-auto rounded-2xl border border-creaw-line bg-white px-5 py-4"
    >
      <ol className="flex min-w-max items-center">
        {stages.map((stage, index) => (
          <Fragment key={stage.id}>
            {index > 0 && (
              <li
                aria-hidden="true"
                className="h-0.5 w-7 shrink-0"
                style={{ backgroundColor: tint }}
              />
            )}
            <li>
              <button
                type="button"
                onClick={() => onOpen(stage)}
                title={stage.is_optional ? `${stage.name} (optional)` : stage.name}
                className="flex items-center gap-2 rounded-full border bg-white py-1.5 pl-1.5 pr-3.5 text-[13px] font-semibold text-creaw-ink transition-colors hover:bg-creaw-surface focus-visible:outline-2 focus-visible:outline-primary"
                style={{
                  borderColor: accent,
                  borderStyle: stage.is_optional ? "dashed" : "solid",
                }}
              >
                <span
                  className="flex size-6 items-center justify-center rounded-full text-[12px] font-bold text-white"
                  style={{ backgroundColor: accent }}
                >
                  {index + 1}
                </span>
                <span className="whitespace-nowrap">{stage.name}</span>
              </button>
            </li>
          </Fragment>
        ))}
      </ol>
      <p className="mt-3 flex items-center gap-4 text-[12.5px] text-creaw-faint">
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block h-3 w-5 rounded-full border"
            style={{ borderColor: accent }}
          />
          Required
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block h-3 w-5 rounded-full border border-dashed"
            style={{ borderColor: accent }}
          />
          Optional
        </span>
        <span>Select a step to see its details.</span>
      </p>
    </section>
  );
}
