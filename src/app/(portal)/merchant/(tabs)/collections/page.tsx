import { notFound } from "next/navigation";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import {
  listMerchantCollectionAccounts,
  listMerchantCollections,
  listMerchantServices,
} from "@/features/merchant/api";
import { MerchantCollectionsView } from "@/features/merchant/components/collections-view";
import { readMerchantReceiptQuery } from "@/features/merchant/model";

/** The Merchant workspace's Collections tab (MER-03): every payment it has received. */
export default async function MerchantCollectionsPage({
  searchParams,
}: PageProps<"/merchant/collections">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantCollectionView)) notFound();
  const query = readMerchantReceiptQuery(await searchParams);
  const canRequestPush = hasPermission(session.grants, PERMISSIONS.merchantPayoutCreate);
  const [page, pushServices, pushAccounts] = await Promise.all([
    listMerchantCollections(query),
    canRequestPush ? listMerchantServices() : Promise.resolve({ ok: true as const, data: [] }),
    canRequestPush
      ? listMerchantCollectionAccounts()
      : Promise.resolve({ ok: true as const, data: [] }),
  ]);
  return (
    <MerchantCollectionsView
      query={query}
      page={page}
      canRequestPush={canRequestPush}
      pushServices={pushServices.ok ? pushServices.data : []}
      pushAccounts={pushAccounts.ok ? pushAccounts.data : []}
    />
  );
}
