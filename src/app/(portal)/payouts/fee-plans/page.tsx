import { FeePlansScreen } from "@/features/collections/config/screens";

/** Fee plans live from payout-service (`/config/fee-plans`). */
export default function FeePlansPage() {
  return <FeePlansScreen service="payout" />;
}
