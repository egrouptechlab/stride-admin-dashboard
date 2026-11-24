import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { PushRegister } from "@/features/collections/components/registers";
import { ATTEMPT_LOOKS, type PushListQuery } from "@/features/collections/model";
import { dayParam, enumParam, idParam, textParam } from "@/lib/url-params";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

/** STK pushes (contract → STK pushes): every push attempt, read-only, `psp.collection.view`. */
export default async function StkPushesPage({ searchParams }: PageProps<"/collections/pushes">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const params = await searchParams;
  const initialQuery: PushListQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    status: enumParam(params.status, Object.keys(ATTEMPT_LOOKS)),
    merchantId: idParam(params.merchant),
    paybillId: idParam(params.paybill),
    resultCode: textParam(params.result, 40)?.match(/^[A-Za-z0-9_.-]+$/)?.[0],
    fromDay: dayParam(params.from),
    toDay: dayParam(params.to),
  };
  const [page, options] = await Promise.all([
    collectionsApi.pushes(initialQuery).catch(() => null),
    collectionsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="STK pushes" section="Collections" />
      {page && options ? (
        <PushRegister
          initial={page}
          initialQuery={initialQuery}
          paybills={options.paybills}
          merchants={options.merchants}
        />
      ) : (
        <AlertBanner tone="warning">
          STK pushes could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
