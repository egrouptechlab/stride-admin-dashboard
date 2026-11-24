import type { StatusTone } from "@/components/ui/status-badge";

/*
 * The dashboards' series colours, as whole Tailwind classes (so they survive the build). A hue
 * tells series apart; it never carries meaning on its own: every mark has a label and a figure
 * beside it. Red is the one status colour here, kept for failures.
 */

export type Hue = "blue" | "teal" | "violet" | "orange" | "amber" | "grey" | "red";

/** `currentColor` for a mark: set on an SVG element drawn with `fill/stroke="currentColor"`. */
export const HUE_INK: Record<Hue, string> = {
  blue: "text-psp-series-blue",
  teal: "text-psp-series-teal",
  violet: "text-psp-series-violet",
  orange: "text-psp-series-orange",
  amber: "text-psp-series-amber",
  grey: "text-psp-series-grey",
  red: "text-psp-danger",
};

/** A solid swatch: legend dots, initials badges. */
export const HUE_FILL: Record<Hue, string> = {
  blue: "bg-psp-series-blue",
  teal: "bg-psp-series-teal",
  violet: "bg-psp-series-violet",
  orange: "bg-psp-series-orange",
  amber: "bg-psp-series-amber",
  grey: "bg-psp-series-grey",
  red: "bg-psp-danger",
};

/** The CSS colour, for SVG gradient stops (which take no class). */
export const HUE_VAR: Record<Hue, string> = {
  blue: "var(--psp-series-blue)",
  teal: "var(--psp-series-teal)",
  violet: "var(--psp-series-violet)",
  orange: "var(--psp-series-orange)",
  amber: "var(--psp-series-amber)",
  grey: "var(--psp-series-grey)",
  red: "var(--psp-danger)",
};

/** The order series take their hue in when nothing says otherwise. */
export const HUE_ORDER: readonly Hue[] = ["blue", "teal", "violet", "orange", "amber", "grey"];

/**
 * Hues for status slices: failures take red first, then orange and amber, so they read as trouble;
 * everything else takes the series order. No two slices share a hue while hues last.
 */
export function statusHues(tones: readonly StatusTone[]): Hue[] {
  const used = new Set<Hue>();
  const pick = (queue: readonly Hue[]) => {
    const hue = queue.find((candidate) => !used.has(candidate)) ?? queue[0];
    used.add(hue);
    return hue;
  };
  // Failures first, so a success slice never takes the orange a failure needs.
  const hues: Hue[] = new Array(tones.length);
  tones.forEach((tone, index) => {
    if (tone === "danger") hues[index] = pick(["red", "orange", "amber"]);
  });
  tones.forEach((tone, index) => {
    if (tone === "danger") return;
    const preferred: Record<Exclude<StatusTone, "danger">, Hue[]> = {
      success: ["teal", "blue", "violet"],
      info: ["blue", "violet", "teal"],
      warning: ["amber", "violet", "orange"],
      neutral: ["grey", "violet", "blue"],
    };
    hues[index] = pick([...preferred[tone], ...HUE_ORDER]);
  });
  return hues;
}
