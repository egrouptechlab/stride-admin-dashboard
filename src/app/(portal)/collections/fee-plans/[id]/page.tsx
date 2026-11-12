import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { FeePlanDetailView } from "@/features/collections/components/fee-plans";

export default async function FeePlanPage({ params }: PageProps<"/collections/fee-plans/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  // undefined: the read failed (shown as a warning); null: no such plan (404).
  const plan = await collectionsApi.feePlan(id).catch(() => undefined);
  if (plan === null) notFound();
  return (
    <>
      <PageHeading title={plan?.name ?? "Fee plan"} section="Collections / Fee plans" />
      {plan ? (
        <FeePlanDetailView
          key={plan.updatedAt}
          plan={plan}
          canManage={hasPermission(session.grants, PERMISSIONS.feeManage)}
          canOpenMerchant={hasPermission(session.grants, PERMISSIONS.merchantView)}
        />
      ) : (
        <AlertBanner tone="warning">
          This plan could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
