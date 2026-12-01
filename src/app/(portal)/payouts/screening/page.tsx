import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { payoutsApi } from "@/features/payouts/api";
import { ScreeningReview } from "@/features/payouts/components/screening-review";
import { SCREENING_TYPE_LABELS, type ScreeningQuery } from "@/features/payouts/model";
import { enumParam } from "@/lib/url-params";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import { servedByMock } from "@/lib/api/data-source";

export default async function ScreeningReviewPage({
  searchParams,
}: PageProps<"/payouts/screening">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  // A dashboard figure (PAY-11) opens this list with its own filters.
  const params = await searchParams;
  const initialQuery: ScreeningQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    state: enumParam(params.state, ["OPEN", "CLOSED"] as const) ?? "OPEN",
    screeningType: enumParam(params.type, Object.keys(SCREENING_TYPE_LABELS)),
  };
  const page = await payoutsApi.screening(initialQuery).catch(() => null);
  return (
    <>
      <PageHeading
        title="Screening review"
        section="Payouts"
        sample={servedByMock("/payouts/screening")}
      />
      {page ? (
        <ScreeningReview initial={page} initialQuery={initialQuery} />
      ) : (
        <AlertBanner tone="warning">
          Screening results could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
