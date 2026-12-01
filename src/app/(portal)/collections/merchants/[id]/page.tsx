import { MerchantScreen } from "@/features/collections/config/screens";

/** One merchant's configuration in collection-service. */
export default async function MerchantPage({ params }: PageProps<"/collections/merchants/[id]">) {
  return <MerchantScreen service="collection" id={(await params).id} />;
}
