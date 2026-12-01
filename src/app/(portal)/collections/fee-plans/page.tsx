import { FeePlansScreen } from "@/features/collections/config/screens";

/** Fee plans live from collection-service (`/config/fee-plans`). */
export default function FeePlansPage() {
  return <FeePlansScreen service="collection" />;
}
