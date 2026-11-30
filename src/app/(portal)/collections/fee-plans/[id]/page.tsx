import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { lookupApi } from "@/features/collections/service/api";
import { FeePlanDetail } from "@/features/collections/service/components/fee-plans";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";

/** One fee plan and its bands, live from collection-service, read-only. */
export default async function FeePlanPage({ params }: PageProps<"/collections/fee-plans/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const { id } = await params;
  if (!/^\d{1,18}$/.test(id)) notFound();
  const lookup = await lookupApi();
  const canManage = hasPermission(session.grants, PERMISSIONS.feeManage);
  const [result, configuration] = await Promise.all([
    lookup.feePlan(Number(id)),
    canManage ? lookup.configuration() : null,
  ]);
  const currencies = configuration?.currencies.ok ? configuration.currencies.data : [];
  if (!result.ok && result.error.status === 404) notFound();
  return (
    <>
      <PageHeading
        title={result.ok ? result.data.plan.name : "Fee plan"}
        section="Collections / Fee plans"
      />
      {result.ok ? (
        <FeePlanDetail
          plan={result.data.plan}
          tiers={result.data.tiers}
          canManage={canManage}
          currencies={currencies}
        />
      ) : (
        <ServiceErrorNotice error={result.error} />
      )}
    </>
  );
}
