import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PayoutWebhookRegister } from "@/features/payouts/components/webhooks";
import { payoutsApi } from "@/features/payouts/api";
import {
  PAYOUT_WEBHOOK_EVENTS,
  PAYOUT_WEBHOOK_LOOKS,
  type PayoutWebhookListQuery,
} from "@/features/payouts/model";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { enumParam, idParam, textParam } from "@/lib/url-params";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import { servedByMock } from "@/lib/api/data-source";

export default async function PayoutWebhooksPage({ searchParams }: PageProps<"/payouts/webhooks">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const params = await searchParams;
  const initialQuery: PayoutWebhookListQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    search: textParam(params.search, 120),
    status: enumParam(params.status, Object.keys(PAYOUT_WEBHOOK_LOOKS)),
    eventType: enumParam(params.eventType, PAYOUT_WEBHOOK_EVENTS),
    merchantId: idParam(params.merchant),
  };
  const page = await payoutsApi.payoutWebhooks(initialQuery).catch(() => null);
  return (
    <>
      <PageHeading
        title="Payout webhooks"
        section="Payouts"
        sample={servedByMock("/payouts/webhooks")}
      />
      {page ? (
        <PayoutWebhookRegister
          initial={page}
          initialQuery={initialQuery}
          canResend={hasPermission(session.grants, PERMISSIONS.payoutWebhookResend)}
        />
      ) : (
        <AlertBanner tone="warning">
          Payout webhooks could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
