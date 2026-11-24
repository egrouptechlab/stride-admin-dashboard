import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { FeePlanRegister } from "@/features/collections/components/fee-plans";
import type { FeePlanListQuery } from "@/features/collections/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

export default async function FeePlansPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const initialQuery: FeePlanListQuery = { page: 1, pageSize: DEFAULT_PAGE_SIZE };
  const page = await collectionsApi.feePlans(initialQuery).catch(() => null);
  return (
    <>
      <PageHeading title="Collection fee plans" section="Collections" />
      {page ? (
        <FeePlanRegister
          initial={page}
          initialQuery={initialQuery}
          canManage={hasPermission(session.grants, PERMISSIONS.feeManage)}
        />
      ) : (
        <AlertBanner tone="warning">
          Fee plans could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
