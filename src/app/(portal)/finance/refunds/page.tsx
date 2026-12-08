import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { RefundQueue } from "@/features/finance/components/refund-queue";
import { listPendingRefunds, refundsClient } from "@/features/finance/refunds-api";

/**
 * Refunds waiting for a second person. Operations propose (`psp.refund.propose`); Finance approves
 * (`psp.refund.approve`). Whoever proposed a refund sees why they can't approve it.
 */
export default async function RefundsPage() {
  const session = await requireSession();
  const canPropose = hasPermission(session.grants, PERMISSIONS.refundPropose);
  const canApprove = hasPermission(session.grants, PERMISSIONS.refundApprove);
  if (!canPropose && !canApprove) notFound();
  const refunds = await listPendingRefunds(refundsClient(), session.user.id);
  return (
    <>
      <PageHeading title="Refunds" section="Finance" />
      {refunds.ok ? (
        <RefundQueue
          initial={refunds.data}
          selfId={session.user.id}
          can={{ approve: canApprove, reject: canApprove || canPropose }}
        />
      ) : (
        <ServiceErrorNotice error={refunds.error} />
      )}
    </>
  );
}
