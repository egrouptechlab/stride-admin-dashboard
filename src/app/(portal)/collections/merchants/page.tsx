import { MerchantsScreen } from "@/features/collections/config/screens";

/** Merchants in collection-service (`GET /config/merchants`), filtered and paged by the service. */
export default async function MerchantsPage({ searchParams }: PageProps<"/collections/merchants">) {
  return <MerchantsScreen service="collection" params={await searchParams} />;
}
