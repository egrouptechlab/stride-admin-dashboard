import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { webhooksApi } from "@/features/collections/service/api";
import { Webhooks } from "@/features/collections/service/components/webhooks";
import { defaultWebhookQuery, toWebhookParams } from "@/features/collections/service/model";
import { loadMerchantOptions } from "@/features/collections/service/report";

/**
 * Merchant webhook deliveries (COL-05) across every merchant, live from collection-service's
 * back-office route (`GET /reports/webhooks`).
 */
export default async function WebhooksPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const query = defaultWebhookQuery();
  const [page, merchants] = await Promise.all([
    (await webhooksApi()).webhooks(toWebhookParams(query)),
    loadMerchantOptions(),
  ]);
  return (
    <>
      <PageHeading title="Webhooks" section="Collections" />
      <Webhooks
        initial={page.ok ? page.data : null}
        initialError={page.ok ? null : page.error}
        initialQuery={query}
        merchants={merchants}
        canResend={hasPermission(session.grants, PERMISSIONS.webhookResend)}
      />
    </>
  );
}
