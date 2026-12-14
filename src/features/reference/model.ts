import type { StatusLooks } from "@/lib/status";

/** What identity delivers: a country (after its currency), or a currency on its own. */
export type ReferenceKind = "countries" | "currencies";

/** The services identity delivers reference data to, in the order screens show them. */
export const DELIVERY_TARGETS = ["collection", "payout", "finance"] as const;
export type DeliveryTarget = (typeof DELIVERY_TARGETS)[number];

export const TARGET_NAMES: Record<DeliveryTarget, string> = {
  collection: "Collection",
  payout: "Payout",
  finance: "Finance",
};

/**
 * One delivery's outcome per service (identity ReferenceDeliveryService). A country goes to
 * Collection and Payout only, after its currency reached them; Finance takes currencies only.
 */
export interface DeliveryResult {
  kind: "COUNTRY" | "CURRENCY";
  code: string;
  currency: Partial<Record<DeliveryTarget, string>>;
  country: Partial<Record<DeliveryTarget, string>>;
}

/** identity's outcome codes; `HTTP_<status>` is the service's refusal. */
export const OUTCOME_LOOKS: StatusLooks = {
  DELIVERED: { label: "Delivered", tone: "success" },
  NOT_CONFIGURED: { label: "Not configured", tone: "neutral" },
  CURRENCY_NOT_DELIVERED: { label: "Currency not delivered", tone: "warning" },
  UNREACHABLE: { label: "Unreachable", tone: "danger" },
};

/** An outcome's label and tone, with `HTTP_409` read as "Refused (409)". */
export function outcomeLook(outcome: string) {
  const refused = /^HTTP_(\d{3})$/.exec(outcome);
  if (refused) return { label: `Refused (${refused[1]})`, tone: "danger" as const };
  return OUTCOME_LOOKS[outcome] ?? { label: outcome, tone: "neutral" as const };
}

/**
 * What reached each service: for a country, the country's own outcome where it was sent and the
 * currency's elsewhere (Finance); for a currency, the currency's.
 */
export function outcomesByTarget(result: DeliveryResult): Record<DeliveryTarget, string | null> {
  const pick = (target: DeliveryTarget) =>
    (result.kind === "COUNTRY" ? result.country[target] : undefined) ??
    result.currency[target] ??
    null;
  return { collection: pick("collection"), payout: pick("payout"), finance: pick("finance") };
}

/** Whether any service still lacks the value, so the screen offers to try again. */
export const needsRetry = (result: DeliveryResult) =>
  Object.values(outcomesByTarget(result)).some((outcome) => outcome && outcome !== "DELIVERED");
