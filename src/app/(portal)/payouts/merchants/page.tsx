import { MerchantsScreen } from "@/features/collections/config/screens";

/** Merchants in payout-service (`GET /config/merchants`), filtered and paged by the service. */
export default async function MerchantsPage({ searchParams }: PageProps<"/payouts/merchants">) {
  return <MerchantsScreen service="payout" params={await searchParams} />;
}
