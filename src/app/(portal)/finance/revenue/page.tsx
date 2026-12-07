import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { dayParam } from "@/lib/url-params";
import { financeReportsApi } from "@/features/finance/service/api";
import { RevenueView } from "@/features/finance/service/components/revenue-view";
import { periodProblem } from "@/features/finance/service/model";

/** Revenue from the ledger for a period of EAT days, today unless the URL names one. */
export default async function RevenuePage({ searchParams }: PageProps<"/finance/revenue">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const params = await searchParams;
  const today = eatToday();
  const asked = { fromDay: dayParam(params.from) ?? today, toDay: dayParam(params.to) ?? today };
  const period = periodProblem(asked) ? { fromDay: today, toDay: today } : asked;
  const result = await financeReportsApi()
    .then((api) => api.revenue(period))
    .catch(() => null);
  return (
    <>
      <PageHeading title="Revenue and costs" section="Finance" />
      <RevenueView
        initial={result?.ok ? result.data : null}
        initialError={
          result?.ok ? null : (result?.error.message ?? "Could not reach the finance service.")
        }
        initialPeriod={period}
        today={today}
      />
    </>
  );
}
