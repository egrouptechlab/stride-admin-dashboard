import { FeeBandsScreen } from "@/features/collections/config/screens";

/** Every fee plan's bands in one list, live from collection-service. */
export default async function FeeBandsPage({ searchParams }: PageProps<"/collections/fee-bands">) {
  return <FeeBandsScreen service="collection" plan={(await searchParams).plan} />;
}
