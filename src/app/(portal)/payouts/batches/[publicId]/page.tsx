import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { payoutsApi } from "@/features/payouts/api";
import { BatchDetailView } from "@/features/payouts/components/batch-detail";

export default async function BatchPage({ params }: PageProps<"/payouts/batches/[publicId]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const { publicId } = await params;
  // undefined: the read failed (shown as a warning); null: no such batch (404).
  const batch = await payoutsApi.batch(publicId).catch(() => undefined);
  if (batch === null) notFound();
  return (
    <>
      <PageHeading
        title={batch?.clientBatchReference ?? "Bulk payout file"}
        section="Payouts / Bulk payout files"
      />
      {batch ? (
        <BatchDetailView
          batch={batch}
          canOpenMerchant={hasPermission(session.grants, PERMISSIONS.merchantView)}
          canCancel={hasPermission(session.grants, PERMISSIONS.payoutUpload)}
        />
      ) : (
        <AlertBanner tone="warning">
          This batch could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
