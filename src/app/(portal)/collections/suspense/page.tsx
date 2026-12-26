import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { suspenseApi } from "@/features/collections/service/api";
import { Suspense } from "@/features/collections/service/components/suspense";
import {
  defaultSuspenseCaseQuery,
  toSuspenseCaseParams,
} from "@/features/collections/service/model";

/**
 * The maker-checker queue for suspense receipts (COL-04), live from collection-service
 * (`GET /reports/suspense-cases`).
 */
export default async function SuspensePage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const query = defaultSuspenseCaseQuery();
  const page = await (await suspenseApi()).cases(toSuspenseCaseParams(query));
  return (
    <>
      <PageHeading title="Suspense" section="Collections" />
      <Suspense
        initial={page.ok ? page.data : null}
        initialError={page.ok ? null : page.error.message}
        initialQuery={query}
        canPropose={hasPermission(session.grants, PERMISSIONS.suspenseWork)}
        canResolve={hasPermission(session.grants, PERMISSIONS.suspenseResolve)}
      />
    </>
  );
}
