import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { SuspenseCaseView } from "@/features/collections/components/suspense-case";

export default async function SuspenseCasePage({
  params,
}: PageProps<"/collections/suspense/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  // undefined: the read failed (shown as a warning); null: no such case (404).
  const subject = await collectionsApi.suspenseCase(id).catch(() => undefined);
  if (subject === null) notFound();
  return (
    <>
      <PageHeading title={`Suspense case #${id}`} section="Collections / Suspense queue" />
      {subject ? (
        <SuspenseCaseView
          key={subject.updatedAt}
          subject={subject}
          access={{
            canWork: hasPermission(session.grants, PERMISSIONS.suspenseWork),
            canResolve: hasPermission(session.grants, PERMISSIONS.suspenseResolve),
          }}
        />
      ) : (
        <AlertBanner tone="warning">
          This case could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
