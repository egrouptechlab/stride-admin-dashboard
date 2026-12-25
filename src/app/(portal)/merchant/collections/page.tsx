import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { listMerchantCollections } from "@/features/merchant/api";
import { MerchantCollectionsView } from "@/features/merchant/components/collections-view";
import { readMerchantReceiptQuery } from "@/features/merchant/model";

/** The Merchant workspace's full collections history (MER-03): every payment it has received. */
export default async function MerchantCollectionsPage({
  searchParams,
}: PageProps<"/merchant/collections">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantCollectionView)) notFound();
  const query = readMerchantReceiptQuery(await searchParams);
  const page = await listMerchantCollections(query);
  return (
    <>
      <PageHeading title="Collections" section="Merchant" />
      <MerchantCollectionsView query={query} page={page} />
    </>
  );
}
