import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { ChargeTypes } from "@/features/collections/config/components/charge-types";
import { lookupApi } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";

/** Charge types in collection-service (`/config/charge-types`); changes need `psp.fee.manage`. */
export default async function ChargeTypesPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const { chargeTypes } = await (await lookupApi()).configuration();
  return (
    <>
      <PageHeading
        title="Charge types"
        section="Collections"
        description="What each fee is for and where it's booked; fee plans set the amounts"
      />
      {chargeTypes.ok ? (
        <ChargeTypes
          items={chargeTypes.data}
          canManage={hasPermission(session.grants, PERMISSIONS.feeManage)}
        />
      ) : (
        <ServiceErrorNotice error={chargeTypes.error} />
      )}
    </>
  );
}
