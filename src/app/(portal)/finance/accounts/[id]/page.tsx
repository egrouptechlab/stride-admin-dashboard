import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { dayParam } from "@/lib/url-params";
import { financeApi } from "@/features/finance/api";
import { StatementView } from "@/features/finance/components/statement-view";
import type { StatementQuery } from "@/features/finance/model";

/** `day` moved back by `days`, on the calendar. */
const daysBefore = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** FIN-02: one account's statement, the last 30 EAT days unless the URL names a period. */
export default async function StatementPage({
  params,
  searchParams,
}: PageProps<"/finance/accounts/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const { id } = await params;
  const accountId = Number(id);
  if (!Number.isSafeInteger(accountId) || accountId < 1) notFound();
  const query = await searchParams;
  const today = eatToday();
  const toDay = dayParam(query.to) ?? today;
  const fromDay = dayParam(query.from) ?? daysBefore(toDay, 29);
  const initialQuery: StatementQuery = {
    accountId,
    fromDay: fromDay <= toDay ? fromDay : toDay,
    toDay,
    page: 1,
    pageSize: 50,
  };
  const result = await financeApi.statement(initialQuery).then(
    (data) => ({ data }),
    () => ({ data: undefined })
  );
  if (result.data === null) notFound();
  return (
    <>
      <PageHeading title={result.data?.account.name ?? "Statement"} section="Finance" />
      {result.data ? (
        <StatementView initial={result.data} initialQuery={initialQuery} />
      ) : (
        <AlertBanner tone="warning">
          The statement could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
