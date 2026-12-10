import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { dayParam } from "@/lib/url-params";
import { financeReportsApi } from "@/features/finance/service/api";
import { ReportProblem } from "@/features/finance/service/components/cells";
import { StatementView } from "@/features/finance/service/components/statement-view";
import {
  addDays,
  DEFAULT_PAGE_SIZE,
  periodProblem,
  type StatementQuery,
} from "@/features/finance/service/model";

/** One account's statement, the last 30 EAT days unless the URL names a period. */
export default async function StatementPage({
  params,
  searchParams,
}: PageProps<"/finance/accounts/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const { id } = await params;
  const accountId = Number(id);
  if (!Number.isSafeInteger(accountId) || accountId < 1) notFound();
  const search = await searchParams;
  const today = eatToday();
  const toDay = dayParam(search.to) ?? today;
  const fromDay = dayParam(search.from) ?? addDays(toDay, -29);
  const asked = { fromDay, toDay };
  // A period the service would refuse falls back to the last 30 days.
  const period = periodProblem(asked) ? { fromDay: addDays(today, -29), toDay: today } : asked;
  const query: StatementQuery = { accountId, ...period, page: 1, pageSize: DEFAULT_PAGE_SIZE };
  const result = await (await financeReportsApi()).statement(query);
  if (!result.ok && result.error.status === 404) notFound();
  return (
    <>
      <PageHeading
        title={result.ok ? result.data.account.accountName : "Statement"}
        section="Finance / Ledger accounts"
      />
      {result.ok ? (
        <StatementView
          initial={result.data}
          initialError={null}
          initialQuery={query}
          canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
        />
      ) : (
        <ReportProblem error={result.error} />
      )}
    </>
  );
}
