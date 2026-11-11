import type { StatusTone } from "@/components/ui/status-badge";
import { titleCase } from "./format";

/** How one status value looks on screen. */
export interface StatusLook {
  label: string;
  tone: StatusTone;
}

/** A module's map from a status vocabulary's values to their looks (one map per vocabulary). */
export type StatusLooks = Readonly<Record<string, StatusLook>>;

/**
 * The look for `value`. Statuses come from the services (spec rule 7), so a value the portal
 * doesn't know yet still renders: as a neutral badge with a readable label, never a crash.
 */
export function statusLook(looks: StatusLooks, value: string): StatusLook {
  return Object.hasOwn(looks, value) ? looks[value] : { label: titleCase(value), tone: "neutral" };
}
