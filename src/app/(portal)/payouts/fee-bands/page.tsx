import { FeeBandsScreen } from "@/features/collections/config/screens";

/** Every fee plan's bands in one list, live from payout-service. */
export default async function FeeBandsPage({ searchParams }: PageProps<"/payouts/fee-bands">) {
  return <FeeBandsScreen service="payout" plan={(await searchParams).plan} />;
}
