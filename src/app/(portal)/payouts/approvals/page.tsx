import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { payoutsApi } from "@/features/payouts/api";
import { ApprovalQueue } from "@/features/payouts/components/approval-queue";
import type { ApprovalQuery } from "@/features/payouts/model";
import { enumParam } from "@/lib/url-params";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import { servedByMock } from "@/lib/api/data-source";

export default async function ApprovalQueuePage({ searchParams }: PageProps<"/payouts/approvals">) {
  const session = await requireSession();
  // Anyone who reads payouts sees the queue; only approvers get the buttons (decided 2026-11-12).
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const params = await searchParams;
  const initialQuery: ApprovalQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    queue: enumParam(params.queue, ["STAFF", "MERCHANT"] as const) ?? "STAFF",
  };
  const page = await payoutsApi.approvals(initialQuery).catch(() => null);
  return (
    <>
      <PageHeading
        title="Approval queue"
        section="Payouts"
        sample={servedByMock("/payouts/approvals")}
      />
      {page ? (
        <ApprovalQueue initial={page} initialQuery={initialQuery} />
      ) : (
        <AlertBanner tone="warning">
          The approval queue could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
