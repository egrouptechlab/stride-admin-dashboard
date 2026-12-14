import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { payoutLookupApi } from "@/features/payouts/service/api";
import { PayoutRecord } from "@/features/payouts/service/components/payout-record";

/** One payout from payout-service, with its provider attempts, charges and callbacks. */
export default async function PayoutPage({ params }: PageProps<"/payouts/list/[publicId]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const { publicId } = await params;
  if (!/^[\w-]{1,64}$/.test(publicId)) notFound();
  const api = await payoutLookupApi();
  const [payout, attempts, charges, callbacks] = await Promise.all([
    api.payout(publicId),
    api.attempts(publicId),
    api.payoutCharges(publicId),
    api.callbacks(publicId),
  ]);
  if (!payout.ok && (payout.error.status === 404 || payout.error.status === 403)) notFound();
  return (
    <>
      <PageHeading
        title={
          payout.ok ? (payout.data.row.merchantTransactionId ?? "Payout request") : "Payout request"
        }
        section="Payouts / Payout requests"
        description={payout.ok ? `Payout ${payout.data.row.payoutId}` : undefined}
      />
      {payout.ok ? (
        <PayoutRecord
          row={payout.data.row}
          body={payout.data.body}
          attempts={attempts}
          charges={charges}
          callbacks={callbacks}
        />
      ) : (
        <ServiceErrorNotice error={payout.error} />
      )}
    </>
  );
}
