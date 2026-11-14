import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { FloatView } from "@/features/finance/components/float-view";
import { floatApi } from "@/features/finance/float-api";

/**
 * FIN-07: the payout float, paybill clearing and money in transit; ledger viewers read, Finance
 * (`psp.float.fund`) records funding and sweeps.
 */
export default async function FloatPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const position = await floatApi.position().catch(() => null);
  return (
    <>
      <PageHeading title="Float funding and sweeps" section="Finance" />
      {position ? (
        <FloatView
          position={position}
          canFund={hasPermission(session.grants, PERMISSIONS.floatFund)}
          canAdjust={hasPermission(session.grants, PERMISSIONS.ledgerAdjust)}
        />
      ) : (
        <AlertBanner tone="warning">
          The float could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
