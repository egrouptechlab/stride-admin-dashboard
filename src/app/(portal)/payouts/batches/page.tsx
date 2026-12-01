import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { payoutsApi } from "@/features/payouts/api";
import { BatchesRegister } from "@/features/payouts/components/batches-register";
import { BATCH_LOOKS, type BatchListQuery } from "@/features/payouts/model";
import { dayParam, enumParam, idParam } from "@/lib/url-params";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import { servedByMock } from "@/lib/api/data-source";

export default async function BatchesPage({ searchParams }: PageProps<"/payouts/batches">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const params = await searchParams;
  const initialQuery: BatchListQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    status: enumParam(params.status, Object.keys(BATCH_LOOKS)),
    merchantId: idParam(params.merchant),
    fromDay: dayParam(params.from),
    toDay: dayParam(params.to),
  };
  const [page, options] = await Promise.all([
    payoutsApi.batches(initialQuery).catch(() => null),
    payoutsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading
        title="Bulk payout files"
        section="Payouts"
        sample={servedByMock("/payouts/batches")}
      />
      {page && options ? (
        <BatchesRegister
          initial={page}
          initialQuery={initialQuery}
          options={options}
          canUpload={hasPermission(session.grants, PERMISSIONS.payoutUpload)}
        />
      ) : (
        <AlertBanner tone="warning">
          Bulk files could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
