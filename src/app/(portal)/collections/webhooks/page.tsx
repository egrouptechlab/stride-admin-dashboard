import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { WebhookRegister } from "@/features/collections/components/webhooks";
import type { WebhookListQuery } from "@/features/collections/model";

export default async function WebhooksPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const initialQuery: WebhookListQuery = { page: 1, pageSize: 25 };
  const page = await collectionsApi.webhooks(initialQuery).catch(() => null);
  return (
    <>
      <PageHeading title="Merchant webhooks" section="Collections" />
      {page ? (
        <WebhookRegister initial={page} initialQuery={initialQuery} />
      ) : (
        <AlertBanner tone="warning">
          Webhooks could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
