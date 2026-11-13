import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PayoutFeePlanDetailView } from "@/features/payouts/components/fee-plans";
import { payoutsApi } from "@/features/payouts/api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";

export default async function PayoutFeePlanPage({ params }: PageProps<"/payouts/fee-plans/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutFeeManage)) notFound();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  // undefined: the read failed (shown as a warning); null: no such plan (404).
  const plan = await payoutsApi.payoutFeePlan(id).catch(() => undefined);
  if (plan === null) notFound();
  return (
    <>
      <PageHeading title={plan?.name ?? "Payout fee plan"} section="Payouts / Fee plans" />
      {plan ? (
        <PayoutFeePlanDetailView
          plan={plan}
          canOpenMerchant={hasPermission(session.grants, PERMISSIONS.merchantView)}
        />
      ) : (
        <AlertBanner tone="warning">
          This payout fee plan could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
