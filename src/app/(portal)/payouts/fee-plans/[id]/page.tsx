import { FeePlanScreen } from "@/features/collections/config/screens";

/** One fee plan and its bands, live from payout-service. */
export default async function FeePlanPage({ params }: PageProps<"/payouts/fee-plans/[id]">) {
  return <FeePlanScreen service="payout" id={(await params).id} />;
}
