import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { textParam } from "@/lib/url-params";
import { financeReportsApi } from "@/features/finance/service/api";
import { EntriesRegister } from "@/features/finance/service/components/entries-register";
import { defaultEntriesQuery, type EntriesQuery } from "@/features/finance/service/model";

/** The ledger's journal entries, newest first, live; `backoffice.ledger.view`. */
export default async function JournalEntriesPage({ searchParams }: PageProps<"/finance/entries">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const params = await searchParams;
  const query: EntriesQuery = {
    ...defaultEntriesQuery(),
    sourceReference: textParam(params.reference, 120)?.trim() ?? "",
  };
  const api = await financeReportsApi();
  const [result, totals] = await Promise.all([api.entries(query), api.entryTotals(query)]);
  return (
    <>
      <PageHeading title="Journal entries" section="Finance" />
      <EntriesRegister
        initial={result.ok ? result.data : null}
        initialError={result.ok ? null : result.error}
        initialQuery={query}
        initialTotals={totals.ok ? totals.data : null}
        initialTotalsError={totals.ok ? null : totals.error}
        canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
      />
    </>
  );
}
