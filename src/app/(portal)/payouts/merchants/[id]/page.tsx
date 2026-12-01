import { MerchantScreen } from "@/features/collections/config/screens";

/** One merchant's configuration in payout-service. */
export default async function MerchantPage({ params }: PageProps<"/payouts/merchants/[id]">) {
  return <MerchantScreen service="payout" id={(await params).id} />;
}
