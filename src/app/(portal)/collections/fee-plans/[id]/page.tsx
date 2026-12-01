import { FeePlanScreen } from "@/features/collections/config/screens";

/** One fee plan and its bands, live from collection-service. */
export default async function FeePlanPage({ params }: PageProps<"/collections/fee-plans/[id]">) {
  return <FeePlanScreen service="collection" id={(await params).id} />;
}
