import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { WebhookDetailView } from "@/features/collections/components/webhooks";

export default async function WebhookPage({ params }: PageProps<"/collections/webhooks/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  // undefined: the read failed (shown as a warning); null: no such webhook (404).
  const webhook = await collectionsApi.webhook(id).catch(() => undefined);
  if (webhook === null) notFound();
  return (
    <>
      <PageHeading title={`Webhook #${id}`} section="Collections / Merchant webhooks" />
      {webhook ? (
        <WebhookDetailView
          key={webhook.updatedAt}
          webhook={webhook}
          access={{
            canResend: hasPermission(session.grants, PERMISSIONS.webhookResend),
            canBulkResend: hasPermission(session.grants, PERMISSIONS.webhookBulkResend),
          }}
        />
      ) : (
        <AlertBanner tone="warning">
          This webhook could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
