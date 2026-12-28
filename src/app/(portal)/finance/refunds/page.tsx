import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { RefundQueue } from "@/features/finance/components/refund-queue";
import { REFUND_STATUSES } from "@/features/finance/refunds";
import { listPendingRefunds, refundsClient } from "@/features/finance/refunds-api";

/**
 * Refunds waiting for a second person, and the history by status. Operations propose
 * (`backoffice.refund.propose`); Finance approves (`backoffice.refund.approve`). Whoever proposed a refund sees
 * why they can't approve it.
 */
export default async function RefundsPage({ searchParams }: PageProps<"/finance/refunds">) {
  const session = await requireSession();
  const canPropose = hasPermission(session.grants, PERMISSIONS.refundPropose);
  const canApprove = hasPermission(session.grants, PERMISSIONS.refundApprove);
  if (!canPropose && !canApprove) notFound();
  const { status: requested } = await searchParams;
  const status = REFUND_STATUSES.find((value) => value === requested) ?? "PENDING_APPROVAL";
  const refunds = await listPendingRefunds(refundsClient(), session.user.id, status);
  return (
    <>
      <PageHeading title="Refunds" section="Finance" />
      {refunds.ok ? (
        <RefundQueue
          initial={refunds.data}
          status={status}
          selfId={session.user.id}
          can={{ approve: canApprove, reject: canApprove || canPropose }}
        />
      ) : (
        <ServiceErrorNotice error={refunds.error} />
      )}
    </>
  );
}
