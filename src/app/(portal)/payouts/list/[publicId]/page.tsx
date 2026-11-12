import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { payoutsApi } from "@/features/payouts/api";
import { PayoutDetailView } from "@/features/payouts/components/payout-detail";

export default async function PayoutPage({ params }: PageProps<"/payouts/list/[publicId]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const { publicId } = await params;
  // undefined: the read failed (shown as a warning); null: no such payout (404).
  const payout = await payoutsApi.payout(publicId).catch(() => undefined);
  if (payout === null) notFound();
  return (
    <>
      <PageHeading title={payout?.clientReference ?? "Payout"} section="Payouts / Payouts" />
      {payout ? (
        <PayoutDetailView
          payout={payout}
          canOpenMerchant={hasPermission(session.grants, PERMISSIONS.merchantView)}
        />
      ) : (
        <AlertBanner tone="warning">
          This payout could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
