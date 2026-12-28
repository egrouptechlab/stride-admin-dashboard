/**
 * Suspense queue rules (spec COL-04; contract → Suspense queue). The screen shows only what the
 * role may do; the actions and the BFF refuse the rest again.
 */
import { titleCase } from "@/lib/format";

export interface CaseActions {
  take: boolean;
  allocate: boolean;
  reverse: boolean;
  writeOff: boolean;
  /** An agent looking at a case in review: say who acts next instead of showing nothing. */
  waitingForSupervisor: boolean;
}

/**
 * What the caller may do with a case. Holders of `backoffice.suspense.work` take OPEN cases; holders of
 * `backoffice.suspense.resolve` (the COO) resolve OPEN or IN_REVIEW ones (decided 2026-11-12). Allocation needs a
 * received payment. CLOSED is final, and REVERSAL_PENDING closes only when the reversal does.
 */
export function caseActions(
  subject: { status: string; hasReceivedPayment: boolean },
  access: { canWork: boolean; canResolve: boolean }
): CaseActions {
  const open = subject.status === "OPEN";
  const resolvable = open || subject.status === "IN_REVIEW";
  const resolve = resolvable && access.canResolve;
  return {
    take: open && access.canWork && !access.canResolve,
    allocate: resolve && subject.hasReceivedPayment,
    reverse: resolve,
    writeOff: resolve,
    waitingForSupervisor: subject.status === "IN_REVIEW" && access.canWork && !access.canResolve,
  };
}

/** Labels for the backend's reason enum (decided 2026-11-12); others read as words. */
export const SUSPENSE_REASONS: Readonly<Record<string, string>> = {
  UNKNOWN_REFERENCE: "Unknown reference",
  INVALID_CHECK_DIGIT: "Reference fails check digit",
  FRACTIONAL_AMOUNT: "Amount has cents",
  UNKNOWN_MERCHANT: "No merchant matched",
};

export const reasonLabel = (code: string) => SUSPENSE_REASONS[code] ?? titleCase(code);

/** The case's SLA as seconds, from the BFF's deadline (the portal never sets an SLA). */
export function slaSecondsOf(createdAt: string, deadline: string | null): number | null {
  if (!deadline) return null;
  return Math.round((Date.parse(deadline) - Date.parse(createdAt)) / 1000);
}
