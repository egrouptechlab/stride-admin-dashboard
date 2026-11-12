/** Provider and paybill rules (spec COL-06; contract → Providers and paybills). */

/**
 * Whether a paybill takes new pushes: both it and its provider must be ACTIVE. Disabling either
 * stops new pushes only; payments already sent are still received and matched.
 */
export function takesPushes(
  provider: { status: string },
  paybill: { status: string }
): { ok: boolean; why: string | null } {
  if (provider.status !== "ACTIVE") return { ok: false, why: "Provider disabled" };
  if (paybill.status !== "ACTIVE") return { ok: false, why: "Paybill disabled" };
  return { ok: true, why: null };
}
