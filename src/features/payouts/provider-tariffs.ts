import { z } from "zod";

/*
 * payout-service's provider tariffs (`/config/provider-tariffs`): which charge type and fee plan
 * carry a payment provider's own fee on each payout type, between two dates. Dates are UTC
 * without a zone, as the service sends them. Shared by server and client: no server imports.
 */

export interface ProviderTariff {
  id: number;
  paymentProviderId: number;
  payoutType: string;
  chargeTypeId: number;
  feePlanId: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: string;
}

export const providerTariffSchema = z.object({
  id: z.number(),
  paymentProviderId: z.number(),
  payoutType: z.string(),
  chargeTypeId: z.number(),
  feePlanId: z.number(),
  effectiveFrom: z.string(),
  effectiveTo: z.string().nullable().optional().default(null),
  status: z.string(),
});

/** What an overlap (409) means for the person editing tariffs. */
export const TARIFF_OVERLAP_MESSAGE =
  "This tariff overlaps another active one for the same provider and type. Change the dates or deactivate the other.";
