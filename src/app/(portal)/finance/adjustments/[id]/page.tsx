import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { adjustmentsApi } from "@/features/finance/adjustments-api";
import { AdjustmentDetail } from "@/features/finance/components/adjustment-detail";

/** FIN-06: one adjustment; ledger viewers read, another person in Finance decides. */
export default async function AdjustmentPage({ params }: PageProps<"/finance/adjustments/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const { id } = await params;
  const adjustmentId = Number(id);
  if (!Number.isSafeInteger(adjustmentId) || adjustmentId < 1) notFound();
  const result = await adjustmentsApi.adjustment(adjustmentId).then(
    (data) => ({ data }),
    () => ({ data: undefined })
  );
  if (result.data === null) notFound();
  return (
    <>
      <PageHeading title={`Adjustment ADJ-${adjustmentId}`} section="Finance" />
      {result.data ? (
        <AdjustmentDetail
          adjustment={result.data}
          canAdjust={hasPermission(session.grants, PERMISSIONS.ledgerAdjust)}
        />
      ) : (
        <AlertBanner tone="warning">
          The adjustment could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
