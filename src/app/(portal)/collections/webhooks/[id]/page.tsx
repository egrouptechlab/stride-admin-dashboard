import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { webhooksApi } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { WebhookDetailView } from "@/features/collections/service/components/webhooks";

/**
 * One merchant webhook, live from collection-service (`GET /reports/webhooks/{id}`): its row,
 * payload and every delivery attempt.
 */
export default async function WebhookPage({ params }: PageProps<"/collections/webhooks/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const result = await (await webhooksApi()).webhook(Number(id));
  if (!result.ok && result.error.status === 404) notFound();
  return (
    <>
      <PageHeading title="Webhook" section="Collections / Webhooks" />
      {result.ok ? (
        <WebhookDetailView
          webhook={result.data}
          canResend={hasPermission(session.grants, PERMISSIONS.webhookResend)}
        />
      ) : (
        <ServiceErrorNotice error={result.error} />
      )}
    </>
  );
}
