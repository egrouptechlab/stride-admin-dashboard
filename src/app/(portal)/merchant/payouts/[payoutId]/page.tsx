import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { getMerchantPayout, listMerchantPayoutCharges } from "@/features/merchant/api";
import { MerchantPayoutDetail } from "@/features/merchant/components/payout-detail";

const PAYOUT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One of the caller's own payouts, live from payout-service, with the charges applied to it. */
export default async function MerchantPayoutPage({
  params,
}: PageProps<"/merchant/payouts/[payoutId]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantPayoutView)) notFound();
  const { payoutId } = await params;
  if (!PAYOUT_ID.test(payoutId)) notFound();
  const [payout, charges] = await Promise.all([
    getMerchantPayout(payoutId),
    listMerchantPayoutCharges(payoutId),
  ]);
  if (!payout.ok && (payout.error.status === 404 || payout.error.status === 403)) notFound();
  return (
    <>
      <PageHeading title="Payout" section="Merchant / Payouts" />
      {payout.ok ? (
        <MerchantPayoutDetail payout={payout.data} charges={charges} />
      ) : (
        <ServiceErrorNotice error={payout.error} />
      )}
    </>
  );
}
