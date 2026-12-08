import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { PlatformPaymentQueue } from "@/features/finance/components/platform-payment-queue";
import { ProposalAvailabilityAlert } from "@/features/finance/components/proposal-availability-alert";
import { payoutLookupApi } from "@/features/payouts/service/api";
import { financeReportsApi } from "@/features/finance/service/api";
import {
  PLATFORM_PAYMENT_STATUSES,
  platformFloatOptions,
} from "@/features/finance/platform-payments";
import {
  listPlatformPayments,
  platformPaymentsClient,
} from "@/features/finance/platform-payments-api";

/**
 * Payments to platforms waiting for a second person, and the history by status. Operations and
 * Finance propose (`psp.platform.propose`); Finance approves (`psp.platform.approve`). Whoever proposed a payment sees
 * why they can't approve it.
 */
export default async function PlatformPaymentsPage({
  searchParams,
}: PageProps<"/finance/platform-payments">) {
  const session = await requireSession();
  const canPropose = hasPermission(session.grants, PERMISSIONS.platformPropose);
  const canApprove = hasPermission(session.grants, PERMISSIONS.platformApprove);
  if (!canPropose && !canApprove) notFound();
  const { status: requested } = await searchParams;
  const status =
    PLATFORM_PAYMENT_STATUSES.find((value) => value === requested) ?? "PENDING_APPROVAL";
  const [payments, float, sources] = await Promise.all([
    listPlatformPayments(platformPaymentsClient(), session.user.id, status),
    financeReportsApi().then((api) => api.float()),
    // A float is offered only while Payout would use it as a source; the list reads without Payout.
    payoutLookupApi().then((api) => api.systemAccounts()),
  ]);
  // Without the float position and Payout's sources the list still reads; proposing needs a float to choose.
  const floats =
    float.ok && sources.ok
      ? platformFloatOptions(
          float.data.floatAccounts,
          sources.data.filter(
            (source) => source.accountStatus === "ACTIVE" && source.assignmentStatus === "ACTIVE"
          )
        )
      : [];
  const proposalUnavailableReason =
    floats.length === 0 ? "Payment initiation unavailable." : undefined;
  return (
    <>
      <PageHeading title="Platform payments" section="Finance" />
      {canPropose && proposalUnavailableReason && (
        <ProposalAvailabilityAlert
          message={proposalUnavailableReason}
          messageId="platform-payment-proposal-availability"
          tone={float.ok && sources.ok ? "warning" : "danger"}
        />
      )}
      {payments.ok ? (
        <PlatformPaymentQueue
          initial={payments.data}
          status={status}
          floats={floats}
          proposalUnavailableReason={canPropose ? proposalUnavailableReason : undefined}
          selfId={session.user.id}
          can={{ approve: canApprove, reject: canApprove || canPropose, propose: canPropose }}
        />
      ) : (
        <ServiceErrorNotice error={payments.error} />
      )}
    </>
  );
}
