import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { listMerchantPayoutAccounts, listMerchantPayouts } from "@/features/merchant/api";
import { MerchantPayoutsView } from "@/features/merchant/components/payouts-view";
import { readMerchantPayoutQuery } from "@/features/merchant/model";

/** The Merchant workspace's full payout history (MER-02), with its own "Initiate payout" dialog. */
export default async function MerchantPayoutsPage({
  searchParams,
}: PageProps<"/merchant/payouts">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantPayoutView)) notFound();
  const canInitiate = hasPermission(session.grants, PERMISSIONS.merchantPayoutCreate);
  const query = readMerchantPayoutQuery(await searchParams);
  const [page, accounts] = await Promise.all([
    listMerchantPayouts(query),
    canInitiate ? listMerchantPayoutAccounts() : Promise.resolve({ ok: true as const, data: [] }),
  ]);
  return (
    <>
      <PageHeading title="Payouts" section="Merchant" />
      <MerchantPayoutsView
        query={query}
        page={page}
        accounts={accounts.ok ? accounts.data : []}
        canInitiate={canInitiate}
      />
    </>
  );
}
