import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PayoutWebhookDetailView } from "@/features/payouts/components/webhooks";
import { payoutsApi } from "@/features/payouts/api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";

export default async function PayoutWebhookPage({ params }: PageProps<"/payouts/webhooks/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const webhook = await payoutsApi.payoutWebhook(id).catch(() => undefined);
  if (webhook === null) notFound();
  const canResend = hasPermission(session.grants, PERMISSIONS.payoutWebhookResend);
  const canBulkResend = hasPermission(session.grants, PERMISSIONS.payoutWebhookBulkResend);
  let deadWebhookCount: number | null = null;
  let deadWebhookCountFailed = false;
  if (webhook && canBulkResend) {
    try {
      const summary = await payoutsApi.deadPayoutWebhooks(webhook.merchantId);
      if (summary) deadWebhookCount = summary.count;
      else deadWebhookCountFailed = true;
    } catch {
      deadWebhookCountFailed = true;
    }
  }
  return (
    <>
      <PageHeading title={`Payout webhook #${id}`} section="Payouts / Payout webhooks" />
      {deadWebhookCountFailed && (
        <AlertBanner tone="warning">
          Could not check dead payout webhooks. Refresh this page to try again.
        </AlertBanner>
      )}
      {webhook ? (
        <PayoutWebhookDetailView
          webhook={webhook}
          access={{
            canResend,
            canBulkResend,
          }}
          deadWebhookCount={deadWebhookCount}
        />
      ) : (
        <AlertBanner tone="warning">
          This payout webhook could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
