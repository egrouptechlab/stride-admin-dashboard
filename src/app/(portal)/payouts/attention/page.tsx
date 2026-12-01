import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { payoutsApi } from "@/features/payouts/api";
import { AttentionList } from "@/features/payouts/components/attention-list";
import type { AttentionQuery } from "@/features/payouts/model";
import { enumParam, idParam } from "@/lib/url-params";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import { servedByMock } from "@/lib/api/data-source";

export default async function NeedingAttentionPage({
  searchParams,
}: PageProps<"/payouts/attention">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  // A dashboard figure (PAY-11) opens this list with its own filters.
  const params = await searchParams;
  const initialQuery: AttentionQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    reason: enumParam(params.reason, ["UNKNOWN", "STUCK", "RETRYABLE"] as const),
    providerId: idParam(params.provider),
  };
  const page = await payoutsApi.attention(initialQuery).catch(() => null);
  return (
    <>
      <PageHeading
        title="Needing attention"
        section="Payouts"
        sample={servedByMock("/payouts/attention")}
      />
      {page ? (
        <AttentionList
          initial={page}
          initialQuery={initialQuery}
          canAct={hasPermission(session.grants, PERMISSIONS.payoutStatusQuery)}
        />
      ) : (
        <AlertBanner tone="warning">
          These payouts could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
