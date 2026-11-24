import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { WebhookRegister } from "@/features/collections/components/webhooks";
import { enumParam, idParam, textParam } from "@/lib/url-params";
import { WEBHOOK_LOOKS, type WebhookListQuery } from "@/features/collections/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

export default async function WebhooksPage({ searchParams }: PageProps<"/collections/webhooks">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  // "Find its webhooks" from Received payments opens filtered by the receipt.
  const params = await searchParams;
  const initialQuery: WebhookListQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    search: textParam(params.search, 120),
    // A dashboard figure opens the list on a status, and maybe one merchant (COL-08).
    status: enumParam(params.status, Object.keys(WEBHOOK_LOOKS)),
    merchantId: idParam(params.merchant),
  };
  const page = await collectionsApi.webhooks(initialQuery).catch(() => null);
  return (
    <>
      <PageHeading title="Merchant webhooks" section="Collections" />
      {page ? (
        <WebhookRegister
          initial={page}
          initialQuery={initialQuery}
          merchantName={textParam(params.merchant_name, 80)}
          canResend={hasPermission(session.grants, PERMISSIONS.webhookResend)}
        />
      ) : (
        <AlertBanner tone="warning">
          Webhooks could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
